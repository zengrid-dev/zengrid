/**
 * @jest-environment jsdom
 */

import { EditorManager } from '../editor-manager';
import { RowEditorManager } from '../row-editor-manager';
import type { CellEditor, EditorParams } from '../cell-editor.interface';

// A minimal editor whose popup / veto hooks are toggled per-test via statics so
// we can exercise EditorManager's customisation branches without real layout.
class HookEditor implements CellEditor<any> {
  static popup = false;
  static position: 'over' | 'under' | undefined = undefined;
  static cancelBeforeStart = false;
  static cancelAfterEnd = false;

  value: any = '';
  init(container: HTMLElement, value: any, _params: EditorParams): void {
    this.value = value ?? '';
    const input = document.createElement('input');
    input.value = String(this.value);
    container.appendChild(input);
  }
  getValue() {
    return this.value;
  }
  focus() {}
  destroy() {}
  isPopup() {
    return HookEditor.popup;
  }
  getPopupPosition() {
    return HookEditor.position as 'over' | 'under';
  }
  isCancelBeforeStart() {
    return HookEditor.cancelBeforeStart;
  }
  isCancelAfterEnd() {
    return HookEditor.cancelAfterEnd;
  }
}

function makeManager(column: any, store: Record<number, any>) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const cellEl = document.createElement('div');
  cellEl.className = 'zg-cell';
  cellEl.setAttribute('data-row', '0');
  cellEl.setAttribute('data-col', '0');
  container.appendChild(cellEl);

  const emitted: Array<{ type: string; payload: any }> = [];
  const mgr = new EditorManager({
    container,
    events: { emit: (type: string, payload: any) => emitted.push({ type, payload }) } as any,
    getValue: (_r, c) => store[c],
    setValue: (_r, c, v) => {
      store[c] = v;
    },
    getColumn: () => column,
    getRowData: () => store,
    getCellElement: () => cellEl,
  });
  return { mgr, container, emitted };
}

describe('EditorManager customisation — popup + lifecycle veto hooks', () => {
  beforeEach(() => {
    HookEditor.popup = false;
    HookEditor.position = undefined;
    HookEditor.cancelBeforeStart = false;
    HookEditor.cancelAfterEnd = false;
  });

  it('renders a popup container (auto-sized, marker class) for editorPopup: true', () => {
    const store = { 0: 'note' };
    const { mgr, container } = makeManager(
      { field: 'name', editable: true, editor: HookEditor, editorPopup: true },
      store
    );

    mgr.startEdit({ row: 0, col: 0 });

    const el = container.querySelector('.zg-editor-container') as HTMLElement;
    expect(el).toBeTruthy();
    expect(el.classList.contains('zg-editor-container--popup')).toBe(true);
    // A popup is not clamped to the cell box — it sizes to its own content.
    expect(el.style.width).toBe('auto');
    expect(el.style.height).toBe('auto');
  });

  it('lets the editor opt into popup mode via isPopup()', () => {
    HookEditor.popup = true;
    const store = { 0: 'x' };
    const { mgr, container } = makeManager(
      { field: 'name', editable: true, editor: HookEditor },
      store
    );

    mgr.startEdit({ row: 0, col: 0 });

    const el = container.querySelector('.zg-editor-container') as HTMLElement;
    expect(el.classList.contains('zg-editor-container--popup')).toBe(true);
  });

  it('editorPopup: false overrides the editor opting in via isPopup()', () => {
    HookEditor.popup = true;
    const store = { 0: 'x' };
    const { mgr, container } = makeManager(
      { field: 'name', editable: true, editor: HookEditor, editorPopup: false },
      store
    );

    mgr.startEdit({ row: 0, col: 0 });

    const el = container.querySelector('.zg-editor-container') as HTMLElement;
    expect(el.classList.contains('zg-editor-container--popup')).toBe(false);
    // Inline editors are clamped to the cell box (width/height set explicitly).
    expect(el.style.width).not.toBe('auto');
  });

  it('isCancelBeforeStart() aborts opening the editor (no edit:start, nothing mounted)', () => {
    HookEditor.cancelBeforeStart = true;
    const store = { 0: 'x' };
    const { mgr, container, emitted } = makeManager(
      { field: 'name', editable: true, editor: HookEditor },
      store
    );

    mgr.startEdit({ row: 0, col: 0 });

    expect(mgr.isEditing()).toBe(false);
    expect(container.querySelector('.zg-editor-container')).toBeNull();
    expect(emitted.some((e) => e.type === 'edit:start')).toBe(false);
  });

  it('isCancelAfterEnd() reverts the commit (no write, no edit:commit)', () => {
    HookEditor.cancelAfterEnd = true;
    const store = { 0: 'original' };
    const { mgr, emitted } = makeManager(
      { field: 'name', editable: true, editor: HookEditor },
      store
    );

    mgr.startEdit({ row: 0, col: 0 });
    // Change what the editor would return, then commit — the veto discards it.
    (mgr as any).currentEditor.value = 'changed';
    mgr.commitEdit();

    expect(store[0]).toBe('original');
    expect(mgr.isEditing()).toBe(false);
    expect(emitted.some((e) => e.type === 'edit:commit')).toBe(false);
    expect(emitted.some((e) => e.type === 'edit:cancel')).toBe(true);
  });
});

describe('popup cleanup before the first layout frame', () => {
  it.each([false, true])('cancels pending position frames (fullRow=%s)', (fullRow) => {
    const host = document.createElement('div');
    const options = {
      container: host,
      getCellElement: () => host,
      getValue: () => 'a',
      setValue: () => {},
      getColumn: () => ({ field: 'value', editor: HookEditor, editorPopup: true }),
      getEditableColumns: () => [0],
    };
    const frame = jest.spyOn(window, 'requestAnimationFrame').mockReturnValue(42);
    const cancel = jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    try {
      const manager = fullRow ? new RowEditorManager(options) : new EditorManager(options);
      if (manager instanceof RowEditorManager) manager.startRowEdit(0);
      else manager.startEdit({ row: 0, col: 0 });
      manager.destroy();
      expect(frame).toHaveBeenCalled();
      expect(cancel).toHaveBeenCalledWith(42);
      expect(host.children).toHaveLength(0);
    } finally {
      frame.mockRestore();
      cancel.mockRestore();
    }
  });
});
