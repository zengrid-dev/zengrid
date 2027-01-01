import { signal, type Signal, type WritableSignal } from '@angular/core';
import type { Zengrid } from '@zengrid/core';

export type GridDataStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface ZenGridReactiveSignals {
  readonly dataStatus: Signal<GridDataStatus>;
  readonly canUndo: Signal<boolean>;
  readonly canRedo: Signal<boolean>;
  readonly isEditing: Signal<boolean>;
  readonly displayedRowCount: Signal<number>;
  readonly pendingCount: Signal<number>;
  readonly conflictCount: Signal<number>;
  readonly errorCount: Signal<number>;
  readonly dirtyRowCount: Signal<number>;
  readonly isDirty: Signal<boolean>;
  readonly revision: Signal<number>;
}

export class ZenGridSignalController implements ZenGridReactiveSignals {
  private readonly _dataStatus: WritableSignal<GridDataStatus> = signal('idle');
  private readonly _canUndo: WritableSignal<boolean> = signal(false);
  private readonly _canRedo: WritableSignal<boolean> = signal(false);
  private readonly _isEditing: WritableSignal<boolean> = signal(false);
  private readonly _displayedRowCount: WritableSignal<number> = signal(0);
  private readonly _pendingCount: WritableSignal<number> = signal(0);
  private readonly _conflictCount: WritableSignal<number> = signal(0);
  private readonly _errorCount: WritableSignal<number> = signal(0);
  private readonly _dirtyRowCount: WritableSignal<number> = signal(0);
  private readonly _isDirty: WritableSignal<boolean> = signal(false);
  private readonly _revision: WritableSignal<number> = signal(0);

  readonly dataStatus: Signal<GridDataStatus> = this._dataStatus.asReadonly();
  readonly canUndo: Signal<boolean> = this._canUndo.asReadonly();
  readonly canRedo: Signal<boolean> = this._canRedo.asReadonly();
  readonly isEditing: Signal<boolean> = this._isEditing.asReadonly();
  readonly displayedRowCount: Signal<number> = this._displayedRowCount.asReadonly();
  readonly pendingCount: Signal<number> = this._pendingCount.asReadonly();
  readonly conflictCount: Signal<number> = this._conflictCount.asReadonly();
  readonly errorCount: Signal<number> = this._errorCount.asReadonly();
  readonly dirtyRowCount: Signal<number> = this._dirtyRowCount.asReadonly();
  readonly isDirty: Signal<boolean> = this._isDirty.asReadonly();
  readonly revision: Signal<number> = this._revision.asReadonly();

  private unsubscribers: Array<() => void> = [];

  connect(grid: Zengrid | null): void {
    this.disconnect();
    if (!grid) return;
    const s = grid.signals;
    if (!s) return;

    const bind = <T>(
      sig: { value: T; subscribe?: (fn: (value: T) => void) => () => void } | undefined,
      apply: (value: T) => void,
    ): void => {
      if (!sig) return;
      if (typeof sig.subscribe === 'function') {
        this.unsubscribers.push(sig.subscribe((value) => apply(value)));
      } else {
        apply(sig.value);
      }
    };

    bind(s.canUndo, (v) => this._canUndo.set(Boolean(v)));
    bind(s.canRedo, (v) => this._canRedo.set(Boolean(v)));
    bind(s.pendingCount, (v) => this._pendingCount.set(v ?? 0));
    bind(s.conflictCount, (v) => this._conflictCount.set(v ?? 0));
    bind(s.errorCount, (v) => this._errorCount.set(v ?? 0));
    bind(s.dirtyRowCount, (v) => this._dirtyRowCount.set(v ?? 0));
    bind(s.isDirty, (v) => this._isDirty.set(Boolean(v)));
    bind(s.revision, (v) => this._revision.set(v ?? 0));
    bind(s.rowCount, (v) => this._displayedRowCount.set(v ?? 0));
  }

  disconnect(): void {
    const fns = this.unsubscribers;
    this.unsubscribers = [];
    for (const unsub of fns) {
      unsub();
    }
  }

  syncFromGrid(grid: Zengrid | null): void {
    if (!grid) return;
    const s = grid.signals;
    if (s) {
      this._canUndo.set(Boolean(s.canUndo.value));
      this._canRedo.set(Boolean(s.canRedo.value));
      this._pendingCount.set(s.pendingCount.value ?? 0);
      this._conflictCount.set(s.conflictCount.value ?? 0);
      this._errorCount.set(s.errorCount.value ?? 0);
      this._dirtyRowCount.set(s.dirtyRowCount.value ?? 0);
      this._isDirty.set(Boolean(s.isDirty.value));
      this._revision.set(s.revision.value ?? 0);
      this._displayedRowCount.set(s.rowCount.value ?? 0);
    }
  }

  onGridEvent(event: string, payload: any, grid: Zengrid | null): void {
    switch (event) {
      case 'loading:start':
        this._dataStatus.set('loading');
        break;
      case 'loading:end':
      case 'data:load':
        this._dataStatus.set('ready');
        break;
      case 'error':
        this._dataStatus.set('error');
        break;
      case 'edit:start':
      case 'edit:rowStart':
        this._isEditing.set(true);
        break;
      case 'edit:end':
      case 'edit:cancel':
      case 'edit:rowCommit':
      case 'edit:rowCancel':
        this._isEditing.set(false);
        break;
      case 'undo-redo:change':
        if (payload) {
          this._canUndo.set(Boolean(payload.canUndo));
          this._canRedo.set(Boolean(payload.canRedo));
        }
        break;
      case 'filter:afterFilter':
        if (typeof payload?.rowsVisible === 'number') {
          this._displayedRowCount.set(payload.rowsVisible);
        }
        break;
    }

    if (
      event === 'edit:commit' ||
      event === 'edit:rowCommit' ||
      event === 'data:change' ||
      event === 'undo-redo:change' ||
      event === 'row:insert' ||
      event === 'row:delete' ||
      event === 'data:load'
    ) {
      this.syncFromGrid(grid);
    }
  }

  reset(): void {
    this.disconnect();
    this._dataStatus.set('idle');
    this._canUndo.set(false);
    this._canRedo.set(false);
    this._isEditing.set(false);
    this._displayedRowCount.set(0);
    this._pendingCount.set(0);
    this._conflictCount.set(0);
    this._errorCount.set(0);
    this._dirtyRowCount.set(0);
    this._isDirty.set(false);
    this._revision.set(0);
  }
}
