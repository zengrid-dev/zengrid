/**
 * @jest-environment jsdom
 */

import { PluginHost } from '../../../grid/plugin-host';
import { GridApiImpl } from '../../../grid/grid-api';
import { GridStoreImpl } from '../../../reactive/store';
import { resetTracking } from '../../../reactive/tracking';
import { resetDebug } from '../../../reactive/debug';
import { resetScheduler } from '../../../reactive/effect-scheduler';
import type { GridPlugin } from '../../../reactive/types';
import type { GridOptions, GridState } from '../../../types';
import { EventEmitter } from '../../../events/event-emitter';
import type { GridEvents } from '../../../events/grid-events';
import type { CellEditor, EditorParams } from '../../../editing/cell-editor.interface';
import { createEditingPlugin } from '../editing-plugin';

/** A controllable editor instance used as the column's `editor`. */
function fakeEditor(returnValue: any): CellEditor {
  return {
    init(container: HTMLElement, _value: any, _params: EditorParams): void {
      container.appendChild(document.createElement('input'));
    },
    getValue: () => returnValue,
    focus() {},
    destroy() {},
  };
}

describe('EditingPlugin valueSetter lifecycle', () => {
  let store: GridStoreImpl;
  let events: EventEmitter<GridEvents>;
  let api: GridApiImpl;
  let host: PluginHost;
  let container: HTMLElement;
  let scrollContainer: HTMLElement;
  let state: GridState;
  let renderingCalls: string[];
  let undoCalls: Array<{ row: number; col: number; oldValue: any; newValue: any }>;
  let emitted: string[];

  const setup = (columns: any[], data: any[][]) => {
    resetTracking();
    resetDebug();
    resetScheduler();

    store = new GridStoreImpl();
    events = new EventEmitter<GridEvents>();
    api = new GridApiImpl(store, events);
    host = new PluginHost(store, api);
    renderingCalls = [];
    undoCalls = [];
    emitted = [];
    for (const name of ['edit:start', 'edit:commit', 'edit:cancel', 'edit:end'] as const) {
      events.on(name, () => emitted.push(name));
    }

    container = document.createElement('div');
    scrollContainer = document.createElement('div');
    container.appendChild(scrollContainer);
    for (let col = 0; col < columns.length; col++) {
      const cell = document.createElement('div');
      cell.className = 'zg-cell';
      cell.dataset['row'] = '0';
      cell.dataset['col'] = String(col);
      scrollContainer.appendChild(cell);
    }
    document.body.appendChild(container);

    state = {
      data,
      selection: [],
      activeCell: null,
      scrollPosition: { top: 0, left: 0 },
      editingCell: null,
    };

    const corePlugin: GridPlugin = { name: 'core', phase: 0, setup: () => {} };
    const domPlugin: GridPlugin = {
      name: 'dom',
      phase: 0,
      setup: (s) => {
        s.extend('dom.scrollContainer', scrollContainer, 'dom');
      },
    };
    const renderingPlugin: GridPlugin = {
      name: 'rendering',
      phase: 0,
      setup: (s) => {
        s.action(
          'rendering:refresh',
          () => {
            renderingCalls.push('refresh');
          },
          'rendering'
        );
        s.action(
          'rendering:updateCells',
          () => {
            renderingCalls.push('updateCells');
          },
          'rendering'
        );
        s.action('rendering:refreshSelectionClasses', () => {}, 'rendering');
      },
    };
    const undoPlugin: GridPlugin = {
      name: 'undo-redo',
      phase: 0,
      setup: (s) => {
        s.action(
          'undoRedo:recordCellEdit',
          (row: number, col: number, oldValue: any, newValue: any) => {
            undoCalls.push({ row, col, oldValue, newValue });
          },
          'undo-redo'
        );
      },
    };

    host.use(corePlugin);
    host.use(domPlugin);
    host.use(renderingPlugin);
    host.use(undoPlugin);
    host.use(
      createEditingPlugin({
        options: { columns } as GridOptions,
        state,
        container,
        events,
        getColumnModel: () => null,
        getDataAccessor: () => ({
          getValue: (row: number, col: number) => state.data[row][col],
        }),
      })
    );
    store.exec('editing:setup');
  };

  afterEach(() => {
    host.destroy();
    document.body.innerHTML = '';
  });

  it('a valueSetter returning false produces no undo entry and no edit:commit', () => {
    const columns = [
      { field: 'status', editable: true, editor: fakeEditor('churned'), valueSetter: () => false },
      { field: 'mrr', editable: true, editor: fakeEditor(0) },
    ];
    setup(columns, [['active', 1200]]);

    store.exec('editing:startEdit', { row: 0, col: 0 });
    expect(store.get('editing.active')).toEqual({ row: 0, col: 0 });

    store.exec('editing:commitEdit');

    expect(state.data[0]).toEqual(['active', 1200]); // write rejected
    expect(undoCalls).toEqual([]); // no undo entry
    expect(emitted).not.toContain('edit:commit');
    expect(emitted).toContain('edit:start');
    expect(emitted).toContain('edit:end'); // the editor still closes
    expect(emitted).not.toContain('edit:cancel');
    expect(store.get('editing.active')).toBeNull();
  });

  it('a valueSetter mutating a sibling via params.data refreshes the whole row', () => {
    const columns = [
      {
        field: 'status',
        editable: true,
        editor: fakeEditor('churned'),
        // editing status also zeroes the mrr sibling, straight on the row data
        valueSetter: ({ newValue, data }: any) => {
          data[0] = newValue;
          if (newValue === 'churned') data[1] = 0;
        },
      },
      { field: 'mrr', editable: true, editor: fakeEditor(0) },
    ];
    setup(columns, [['active', 1200]]);

    store.exec('editing:startEdit', { row: 0, col: 0 });
    store.exec('editing:commitEdit');

    expect(state.data[0]).toEqual(['churned', 0]); // both fields written
    // the sibling write repaints the row, not just the edited cell
    expect(renderingCalls).toContain('refresh');
    expect(renderingCalls).not.toContain('updateCells');
    expect(undoCalls).toEqual([{ row: 0, col: 0, oldValue: 'active', newValue: 'churned' }]);
    expect(emitted).toEqual(['edit:start', 'edit:commit', 'edit:end']);
  });
});
