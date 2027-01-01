import { h, Teleport, shallowReactive, nextTick, type Slots } from 'vue';
import type {
  CellEditor,
  ColumnDef,
  RenderParams,
  EditorParams,
  HeaderRenderParams,
  Zengrid,
} from '@zengrid/core';

interface Entry {
  target: HTMLElement;
  key: number;
  name: string;
  props: object;
  row?: number;
}

/** Vue owns the children of each private target. Core can recycle its parent immediately. */
export class SlotBridge {
  private entries = shallowReactive(new Map<HTMLElement, Entry>());
  private id = 0;
  private grid?: Zengrid;
  constructor(private slots: Slots) {}

  private put(el: HTMLElement, name: string, props: object, row?: number) {
    let entry = this.entries.get(el);
    if (!entry || entry.target.parentNode !== el) {
      const target = el.ownerDocument.createElement('div');
      el.replaceChildren(target);
      entry = { target, name, props, row, key: ++this.id };
    }
    const key = entry.row === row && entry.name === name ? entry.key : ++this.id;
    this.entries.set(el, { ...entry, key, name, row, props });
  }
  private remove = (el: HTMLElement) => {
    this.entries.get(el)?.target.remove();
    this.entries.delete(el);
  };
  render() {
    return Array.from(this.entries.values(), ({ key, target, name, props }) =>
      h(Teleport, { key, to: target }, this.slots[name]?.(props) ?? [])
    );
  }
  connect(grid: Zengrid) {
    this.grid = grid;
    const render = (el: HTMLElement, p: HeaderRenderParams) =>
      this.put(el, 'header-' + p.column.field, p);
    grid.getGridApi().getMethod('header', 'registerRenderer')?.('vue-header', {
      render,
      update: render,
      destroy: this.remove,
    });
    return () => {
      this.grid = undefined;
      for (const el of this.entries.keys()) this.remove(el);
    };
  }
  private source(p: RenderParams | EditorParams) {
    const sourceRow = this.grid!.rows.toSourceIndex(p.cell.row);
    return { sourceRow, cell: { ...p.cell, row: sourceRow } };
  }
  column(def: ColumnDef): ColumnDef {
    const next = { ...def };
    const cell = 'cell-' + def.field;
    if (this.slots[cell]) {
      const render = (el: HTMLElement, p: RenderParams) => {
        const coords = this.source(p);
        this.put(el, cell, { ...p, ...coords }, coords.sourceRow);
      };
      next.renderer = { render, update: render, destroy: this.remove, cacheable: false };
    }
    if (this.slots['header-' + def.field])
      next.header = {
        ...(typeof def.header === 'string' ? { text: def.header } : def.header),
        renderer: 'vue-header',
      };
    const editor = 'editor-' + def.field;
    if (this.slots[editor]) next.editor = this.editor(editor);
    return next;
  }
  private editor(name: string) {
    const bridge = this;
    return class implements CellEditor<unknown> {
      private element?: HTMLElement;
      private value: unknown;
      private requested = false;
      init(el: HTMLElement, value: unknown, params: EditorParams) {
        this.element = el;
        this.value = value;
        const coords = bridge.source(params);
        const onChange = (v: unknown) => {
          if (!this.element) return;
          this.value = v;
          params.onChange?.(v);
          if (this.element) draw();
        };
        const draw = () =>
          bridge.put(
            el,
            name,
            { ...params, ...coords, value: this.value, onChange },
            coords.sourceRow
          );
        draw();
        void nextTick(() => {
          if (this.element && (this.requested || !bridge.grid?.editing.isEditingRow()))
            this.focus();
        });
      }
      getValue() {
        return this.value;
      }
      focus() {
        const node = this.element?.querySelector<HTMLElement>(
          'input,textarea,select,button,[contenteditable="true"],[tabindex]'
        );
        this.requested = !node;
        node?.focus();
      }
      destroy() {
        if (this.element) bridge.remove(this.element);
        this.element = undefined;
      }
    };
  }
}
