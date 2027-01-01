/** @jest-environment node */
import { h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { ZenGrid } from '../src';

test('server rendering never constructs Core or reads the DOM', async () => {
  const ready = jest.fn();
  const html = await renderToString(
    h(ZenGrid, { data: [[1]], 'aria-label': 'Orders', onReady: ready })
  );
  expect(html).toContain('Orders');
  expect(ready).not.toHaveBeenCalled();
});
