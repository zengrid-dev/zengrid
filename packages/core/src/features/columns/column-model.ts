import { ReactiveState } from '@zengrid/shared';
import type { StateSubscriber } from '@zengrid/shared';
import type { ColumnDef } from '../../types/column';
import type { ColumnState, ColumnEvent, ColumnConstraints } from './types';
import { clampWidth, defaultConstraints, initialColumn } from './column-definition';

/** Reactive column state shared by layout, rendering and the public grid API. */
export class ColumnModel extends ReactiveState<ColumnState, ColumnEvent> {
  private fieldToId = new Map<string, string>();
  private constraints = new Map<string, ColumnConstraints>();

  constructor(definitions: ColumnDef[]) {
    super();
    this.initialize(definitions);
  }

  override destroy(): void {
    this.fieldToId.clear();
    this.constraints.clear();
    super.destroy();
  }

  /** @internal Replace the schema as one transaction, retaining all live subscribers. */
  replaceDefinitions(definitions: ColumnDef[]): void {
    this.batch(() => {
      const previous = this.getKeys();
      this.fieldToId.clear();
      this.constraints.clear();
      this.initialize(definitions, true);
      for (const id of previous) {
        if (this.constraints.has(id)) continue;
        const state = this.getState(id)!;
        this.deleteState(id, {
          type: 'definition',
          columnId: id,
          oldValue: state.definition,
          state,
        });
      }
    });
  }

  private initialize(definitions: ColumnDef[], replacing = false): void {
    definitions.forEach((def, index) => {
      const { state, constraints } = initialColumn(def, index, this.constraints);
      const { id, width, actualWidth } = state;
      const previous = this.getState(id)?.definition;
      if (!this.fieldToId.has(def.field)) this.fieldToId.set(def.field, id);
      this.constraints.set(id, constraints);
      this.setState(
        id,
        state,
        replacing
          ? { type: 'definition', columnId: id, oldValue: previous, newValue: def, state }
          : { type: 'width', columnId: id, newValue: width, actualValue: actualWidth, state }
      );
    });
  }

  subscribe(columnId: string, subscriber: StateSubscriber<ColumnEvent>): () => void {
    return this.subscribeToKey(columnId, subscriber);
  }

  subscribeAll(subscriber: StateSubscriber<ColumnEvent>): () => void {
    return this.subscribeGlobal(subscriber);
  }

  setWidth(columnId: string, width: number): void {
    const state = this.getState(columnId);
    if (!state) return;

    const constraints = this.constraints.get(columnId) ?? defaultConstraints;
    const actualWidth = clampWidth(width, constraints);

    this.setState(
      columnId,
      { ...state, width, actualWidth },
      {
        type: 'width',
        columnId,
        oldValue: state.width,
        newValue: width,
        actualValue: actualWidth,
        state: { ...state, width, actualWidth },
      }
    );
  }

  getWidth(columnId: string): number | undefined {
    return this.getState(columnId)?.actualWidth;
  }

  getWidths(): Array<{ id: string; width: number }> {
    return this.getColumnsInOrder().map((col) => ({ id: col.id, width: col.actualWidth }));
  }

  getConstraints(columnId: string): ColumnConstraints | undefined {
    return this.constraints.get(columnId);
  }

  setConstraints(columnId: string, newConstraints: Partial<ColumnConstraints>): void {
    const current = this.constraints.get(columnId);
    if (!current) return;

    const merged: ColumnConstraints = {
      minWidth: newConstraints.minWidth ?? current.minWidth,
      maxWidth: newConstraints.maxWidth ?? current.maxWidth,
    };
    this.constraints.set(columnId, merged);

    // Re-apply constraints to current width
    const state = this.getState(columnId);
    if (state) {
      const actualWidth = clampWidth(state.width, merged);
      if (actualWidth !== state.actualWidth) {
        this.setState(
          columnId,
          { ...state, actualWidth },
          {
            type: 'width',
            columnId,
            oldValue: state.actualWidth,
            newValue: state.width,
            actualValue: actualWidth,
            state: { ...state, actualWidth },
          }
        );
      }
    }
  }

  isResizable(columnId: string): boolean {
    const state = this.getState(columnId);
    return state?.definition.resizable !== false;
  }

  /** @internal Update a column from a plugin. */
  updateState(columnId: string, updates: Partial<ColumnState>, event: ColumnEvent): void {
    const state = this.getState(columnId);
    if (!state) return;

    const newState = { ...state, ...updates };
    this.setState(columnId, newState, event);
  }

  /** @internal Deliver plugin changes in one batch. */
  batchUpdate(updates: () => void): void {
    this.batch(updates);
  }

  getColumn(columnId: string): ColumnState | undefined {
    return this.getState(columnId);
  }

  getColumnByField(field: string): ColumnState | undefined {
    const id = this.fieldToId.get(field);
    return id ? this.getState(id) : undefined;
  }

  getColumns(): ColumnState[] {
    const columns: ColumnState[] = [];
    this.constraints.forEach((_constraints, id) => {
      const state = this.getState(id);
      if (state) columns.push(state);
    });
    return columns;
  }

  getVisibleColumns(): ColumnState[] {
    return this.getColumns().filter((col) => col.visible);
  }

  getVisibleColumnsInOrder(): ColumnState[] {
    return this.getVisibleColumns().sort((a, b) => a.order - b.order);
  }

  getVisibleCount(): number {
    return this.getVisibleColumns().length;
  }

  getCount(): number {
    return this.constraints.size;
  }

  getColumnsInOrder(): ColumnState[] {
    return this.getColumns().sort((a, b) => a.order - b.order);
  }
}
