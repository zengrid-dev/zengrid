# @zengrid/angular

Standalone components for Angular 18–21 with Angular Forms. These commands target release 1.7.0 once published.

```sh
npm install --save-exact @zengrid/angular@1.7.0 @zengrid/core@1.7.0
# or
pnpm add --save-exact @zengrid/angular@1.7.0 @zengrid/core@1.7.0
```

Add `@import '@zengrid/core/styles.css';` to global styles.css.

```ts
import { Component, signal } from '@angular/core'
import { ZenGridComponent } from '@zengrid/angular'

@Component({
  standalone: true, selector: 'app-orders', imports: [ZenGridComponent],
  template: '<zen-grid style="height:320px" [columns]="columns" [data]="rows()" />'
})
export class Orders {
  rows = signal([['A'], ['B']])
  columns = [{ field: 'id', header: 'Order', sortable: true }]
}
```

Replace rows with `rows.set(nextRows)`. The grid mounts after render. Read gridInstance
on the client. The component releases plugins and extensions on removal and destruction.

[Templates and events](https://zengrid.dev/guides/angular-community/) ·
[Activate Enterprise and bind extensions](https://zengrid.dev/guides/angular-enterprise/)
