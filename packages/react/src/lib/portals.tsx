import { type ComponentType, type ReactNode, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type {
  CellEditor,
  ColumnDef,
  EditorParams,
  HeaderRenderParams,
  RenderParams,
  Zengrid,
} from '@zengrid/core';

export interface ReactEditorProps extends EditorParams {
  value: unknown;
  onChange(value: unknown): void;
}
export interface ColumnComponents {
  cell?: ComponentType<RenderParams & { sourceRow: number }>;
  header?: ComponentType<HeaderRenderParams>;
  editor?: ComponentType<ReactEditorProps>;
}
export type GridComponents = Readonly<Record<string, ColumnComponents>>;

interface Entry {
  target: HTMLElement;
  node: ReactNode;
  id: number;
}

/** Each pooled element gets a private mount node. Core may detach the node
 * immediately while React still needs to unmount its contents on commit. */
export class GridPortals {
  private entries = new Map<HTMLElement, Entry>();
  private counter = 0;
  private version = 0;
  private listeners = new Set<() => void>();
  private grid?: Zengrid;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  snapshot = () => this.version;
  private notify() {
    this.version++;
    for (const update of this.listeners) update();
  }
  private put(element: HTMLElement, node: ReactNode) {
    const existing = this.entries.get(element);
    if (existing) existing.node = node;
    else {
      const target = element.ownerDocument.createElement('div');
      element.replaceChildren(target);
      this.entries.set(element, { target, node, id: ++this.counter });
    }
    this.notify();
  }
  private remove = (element: HTMLElement) => {
    this.entries.get(element)?.target.remove();
    if (this.entries.delete(element)) this.notify();
  };
  render() {
    return Array.from(this.entries.values(), ({ node, target, id }) =>
      createPortal(node, target, id)
    );
  }
  connect(grid: Zengrid, components: () => GridComponents | undefined) {
    this.grid = grid;
    const header = (element: HTMLElement, params: HeaderRenderParams) => {
      const Header = components()?.[params.column.field]?.header;
      if (Header) this.put(element, <Header {...params} />);
    };
    grid.getGridApi().getMethod('header', 'registerRenderer')?.('react-header', {
      render: header,
      update: header,
      destroy: this.remove,
    });
    return () => {
      this.grid = undefined;
      this.entries.clear();
      this.notify();
    };
  }
  column(def: ColumnDef, components?: ColumnComponents): ColumnDef {
    if (!components) return def;
    const { cell: Cell, header, editor: Editor } = components;
    const next = { ...def };
    if (Cell) {
      const render = (element: HTMLElement, params: RenderParams) => {
        const sourceRow = this.grid!.rows.toSourceIndex(params.cell.row);
        this.put(element, <Cell key={sourceRow} {...params} sourceRow={sourceRow} />);
      };
      next.renderer = { render, update: render, destroy: this.remove, cacheable: false };
    }
    if (header)
      next.header = {
        ...(typeof def.header === 'string' ? { text: def.header } : def.header),
        renderer: 'react-header',
      };
    if (Editor) {
      const host = this;
      next.editor = class implements CellEditor<unknown> {
        private element?: HTMLElement;
        private value: unknown;
        private focusRequested = false;
        private mounted = (node: HTMLDivElement | null) => {
          if (node && (this.focusRequested || !host.grid?.editing.isEditingRow())) this.focus();
        };
        init(element: HTMLElement, value: unknown, params: EditorParams) {
          this.element = element;
          this.value = value;
          const onChange = (newValue: unknown) => {
            this.value = newValue;
            params.onChange?.(newValue);
            if (this.element) draw();
          };
          const draw = () =>
            host.put(
              element,
              <div ref={this.mounted} style={{ width: '100%', height: '100%' }}>
                <Editor {...params} value={this.value} onChange={onChange} />
              </div>
            );
          draw();
        }
        getValue() {
          return this.value;
        }
        focus() {
          const target = this.element?.querySelector<HTMLElement>(
            'input,textarea,select,button,[contenteditable="true"],[tabindex]'
          );
          this.focusRequested = !target;
          target?.focus();
        }
        destroy() {
          if (this.element) host.remove(this.element);
          this.element = undefined;
        }
      };
    }
    return next;
  }
}

export function PortalOutlet({ host }: { host: GridPortals }) {
  useSyncExternalStore(host.subscribe, host.snapshot, host.snapshot);
  return <>{host.render()}</>;
}
