import { createApp, h, shallowReactive, nextTick } from 'vue';
import { ZenGrid, Zengrid, TextEditor, type ColumnDef, type ZenGridProps } from '../src';

it('matches direct Core over 1000 seeded sort, filter, selection and edit sequences', async () => {
  let seed = 0x83a40b;
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
  const columns: ColumnDef[] = [
    { field: 'id', header: 'ID', sortable: true },
    { field: 'text', header: 'Text', editable: true, editor: TextEditor },
  ];
  const data = Array.from({ length: 8 }, (_, i) => [String(i), 'x']);
  const props = shallowReactive<ZenGridProps>({ columns, data });
  const hosts = [0, 1].map(() => document.body.appendChild(document.createElement('div')));
  jest.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(360);
  jest.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(180);
  let vue!: Zengrid;
  const app = createApp({
    render: () => h(ZenGrid, { ...props, onReady: (g: Zengrid) => (vue = g) }),
  });
  app.mount(hosts[0]);
  const direct = new Zengrid(hosts[1], {
    rowCount: 8,
    colCount: 2,
    rowHeight: 30,
    colWidth: 100,
    columns,
    autoRender: false,
  });
  direct.setData(data.map((row) => row.slice()));
  direct.render();
  const view = (g: Zengrid) =>
    Array.from({ length: g.rows.getDisplayedRowCount() }, (_, i) => g.rows.toSourceIndex(i));
  try {
    for (let n = 0; n < 1000; n++) {
      const direction = next() > 0x7fffffff ? 'desc' : 'asc';
      const hidden = String(next() >>> 29);
      props.sortState = [{ column: 0, direction }];
      props.filterState = [
        { column: 0, logic: 'AND', conditions: [{ operator: 'notEquals', value: hidden }] },
      ];
      direct.sort.setState([...props.sortState]);
      direct.filter.setState([...props.filterState]);
      const index = (next() >>> 16) % 7;
      const source = direct.rows.toSourceIndex(index);
      props.selection = [{ startRow: source, endRow: source, startCol: 1, endCol: 1 }];
      direct.selection.selectRange(source, 1, source, 1);
      direct.refresh();
      await nextTick();
      expect(view(vue)).toEqual(view(direct));
      expect(vue.selection.getRanges()).toEqual(direct.selection.getRanges());
      for (const grid of [direct, vue]) {
        grid.editing.startEdit({ row: index, col: 1 }, 'edit' + n);
        grid.editing.commitEdit();
      }
      expect(vue.getData(source, 1)).toBe('edit' + n);
      expect(vue.getData(source, 1)).toBe(direct.getData(source, 1));
      expect(data[source][1]).toBe('x');
    }
  } finally {
    app.unmount();
    direct.destroy();
    hosts.forEach((el) => el.remove());
    jest.restoreAllMocks();
  }
}, 120000);
