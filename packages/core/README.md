# @zengrid/core

ZenGrid 1.7.0 for JavaScript and TypeScript. This release uses Shared 1.4.0 and Engine 0.1.0.
The commands target the release registry once published.

```sh
npm install --save-exact @zengrid/core@1.7.0
# or
pnpm add --save-exact @zengrid/core@1.7.0
```

Add `<div id="orders" style="height:320px"></div>` to the page. In a browser module with CSS bundling use

```js
import { Zengrid, createGridExtensions } from '@zengrid/core'
import '@zengrid/core/styles.css'

const grid = new Zengrid(document.getElementById('orders'), {
  rowCount: 2, colCount: 1, rowHeight: 36, colWidth: 180,
  columns: [{ field: 'note', header: 'Note', editable: true, editor: 'text' }]
})
grid.setData([['Ready'], ['Queued']])
grid.render()
const extensions = createGridExtensions(grid)
extensions.update([g => g.on('edit:commit', e => console.log(e.cell, e.newValue))])
export function destroy() {
  try { extensions.dispose() } finally { grid.destroy() }
}
```

Use setData for replacements. Register one stable reference per manager or factory.
Retained references stay attached until removal. Cleanup runs in reverse installation order.
Mount after hydration. Enterprise is optional and uses a separate pair of private archives.

[JavaScript](https://zengrid.dev/guides/javascript-community/) ·
[TypeScript](https://zengrid.dev/guides/typescript-community/) ·
[Enterprise migration](https://zengrid.dev/guides/framework-installation/)

Community is MIT licensed.
