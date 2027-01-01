import ts from 'typescript';

export const platforms = {
  javascript: ['JavaScript', 'ES modules in a browser app', 'js'],
  typescript: ['TypeScript', 'TypeScript 5.5–5.9 with strict checking', 'ts'],
  angular: ['Angular', 'Angular 18–21 with matching Angular Forms', 'ts'],
  vue: ['Vue', 'Vue 3.5+ with TypeScript', 'ts'],
  react: ['React', 'React and React DOM 18 or 19', 'tsx'],
};
function vanilla(paid) {
  return `import { Zengrid, createGridExtensions, type GridOptions, type GridEvents } from '@zengrid/core'

class NoteEditor {
  input = document.createElement('input')
  init(host: HTMLElement, value: unknown) {
    this.input.value = String(value ?? '')
    host.append(this.input)
  }
  getValue() { return this.input.value.trim() }
  focus() { this.input.focus() }
  destroy() { this.input.remove() }
}
function paint(el: HTMLElement, params: { value: unknown }) {
  el.textContent = 'Order ' + params.value
}
export function mount(host: HTMLElement) {
  host.style.height = '320px'
  ${paid ? 'const flash = changeHighlight()\n  ' : ''}const options: GridOptions = {
    rowCount: 2, colCount: 2, rowHeight: 36, colWidth: 160, autoRender: false,
    ${paid ? 'cellStyleProvider: flash,\n    ' : ''}columns: [
      { field: 'id', header: 'Order', sortable: true,
        renderer: { render: paint, update: paint, destroy() {} } },
      { field: 'note', header: 'Note', editable: true, editor: NoteEditor }
    ]
  }
  const grid = new Zengrid(host, options)
  grid.setData([['A', 'Ready'], ['B', 'Queued']])
  grid.render()
  const extensions = createGridExtensions(grid)
  extensions.update([${paid ? 'flash, ' : ''}g => g.on('edit:commit',
    (e: GridEvents['edit:commit']) => console.log(e.cell, e.newValue))])
  return {
    update(rows: string[][]) { grid.setData(rows); grid.render() },
    destroy() { try { extensions.dispose() } finally { grid.destroy() } }
  }
}
const orders = mount(document.getElementById('orders')!)
orders.update([['A', 'Shipped'], ['B', 'Queued']])`;
}

function angular(paid) {
  return `import { Component, signal } from '@angular/core'
import { ZenGridComponent, ZenColumnComponent, ZenCellTemplateDirective,
  ZenEditorTemplateDirective } from '@zengrid/angular'

@Component({
  selector: 'app-orders', standalone: true,
  imports: [ZenGridComponent, ZenColumnComponent, ZenCellTemplateDirective, ZenEditorTemplateDirective],
  template: \`
    <button (click)="ship()">Ship A</button>
    <zen-grid style="height:320px" [data]="rows()" (editCommit)="last = $event.newValue"${paid ? '\n      [cellStyleProvider]="flash" [extensions]="extensions"' : ''}>
      <zen-column field="id" header="Order" [sortable]="true">
        <ng-template zenCellTemplate let-id><strong>{{ id }}</strong></ng-template>
      </zen-column>
      <zen-column field="note" header="Note" [editable]="true">
        <ng-template zenEditorTemplate let-value let-change="onChange">
          <input #box [value]="value" (input)="change(box.value)" />
        </ng-template>
      </zen-column>
    </zen-grid>
    <output>{{ last }}</output>
  \`
})
export class Orders {
  ${paid ? 'readonly flash = changeHighlight()\n  readonly extensions = [this.flash]\n  ' : ''}last: unknown = ''
  rows = signal([['A', 'Ready'], ['B', 'Queued']])
  ship() { this.rows.set([['A', 'Shipped'], ['B', 'Queued']]) }
}`;
}

function vue(paid) {
  return `import { defineComponent, h, shallowRef } from 'vue'
import { ZenGrid, type ColumnDef, type GridEvents, type VueEditorParams } from '@zengrid/vue'

export const Orders = defineComponent({
  setup() {
    const rows = shallowRef([['A', 'Ready'], ['B', 'Queued']])
    const columns: ColumnDef[] = [
      { field: 'id', header: 'Order', sortable: true },
      { field: 'note', header: 'Note', editable: true }
    ]
    ${paid ? 'const flash = changeHighlight()\n    const extensions = [flash]\n    ' : ''}function ship() { rows.value = [['A', 'Shipped'], ['B', 'Queued']] }
    return () => [
      h('button', { onClick: ship }, 'Ship A'),
      h(ZenGrid, {
        columns, data: rows.value, style: { height: '320px' },
        ${paid ? 'extensions, cellStyleProvider: flash,\n        ' : ''}onEditCommit: (event: GridEvents['edit:commit']) => console.log(event.newValue)
      }, {
        'cell-id': ({ value }: { value: unknown }) => h('strong', 'Order ' + value),
        'editor-note': ({ value, onChange }: VueEditorParams) => h('input', {
          autofocus: true, value: String(value),
          onInput: (e: Event) => onChange((e.target as HTMLInputElement).value)
        })
      })
    ]
  }
})`
}

function react(paid) {
  return `import { ${paid ? 'useMemo, ' : ''}useState } from 'react'
import { ZenGrid, useGridInstance, type GridComponents } from '@zengrid/react'

const columns = [
  { field: 'id', header: 'Order', sortable: true },
  { field: 'note', header: 'Note', editable: true }
]
const components: GridComponents = {
  id: { cell: ({ value }) => <strong>{String(value)}</strong> },
  note: { editor: ({ value, onChange }) =>
    <input autoFocus value={String(value)} onChange={e => onChange(e.target.value)} /> }
}
export function Orders() {
  const [grid, ref] = useGridInstance()
  const [rows, setRows] = useState([['A', 'Ready'], ['B', 'Queued']])
  ${paid ? 'const flash = useMemo(() => changeHighlight(), [])\n  ' : ''}return <>
    <button onClick={() => setRows([['A', 'Shipped'], ['B', 'Queued']])}>Ship A</button>
    <button onClick={() => grid?.undoRedo.undo()}>Undo</button>
    <ZenGrid ref={ref} style={{ height: 320 }} columns={columns} data={rows}
      ${paid ? 'cellStyleProvider={flash} extensions={[flash]}\n      ' : ''}components={components} onEditCommit={event => console.log(event.newValue)} />
  </>
}`;
}

export function sample(platform, paid) {
  const styles =
    platform === 'angular'
      ? ''
      : "import '@zengrid/core/styles.css'\n" + (paid ? "import '@zengrid/enterprise/styles.css'\n" : '');
  const activation = paid
    ? `import { activateEnterprise, changeHighlight } from '@zengrid/enterprise/grid'
activateEnterprise('YOUR_LICENSE_KEY')
`
    : '';
  const source =
    styles + activation + ({ react, angular, vue }[platform] ?? vanilla)(paid);
  return platform === 'javascript'
    ? ts
        .transpileModule(source, {
          compilerOptions: {
            target: ts.ScriptTarget.ES2022,
            module: ts.ModuleKind.ESNext,
          },
        })
        .outputText.trim()
    : source;
}
