import { build, preview } from 'vite';
import { chromium, firefox, webkit } from '@playwright/test';
import assert from 'node:assert/strict';

export async function browserCheck(root, target, engines = { chromium, firefox, webkit }) {
  const config = { root, configFile: false, logLevel: 'error' };
  await build({ ...config, build: { minify: false } });
  const server = await preview({ ...config, preview: { host: '127.0.0.1', port: 0 } });
  try {
    for (const [name, engine] of Object.entries(engines)) {
      const browser = await engine.launch();
      const errors = [];
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(20000);
        page.on('pageerror', (e) => {
          errors.push(e.message);
          console.error('pageerror', e.stack?.slice(0, 550));
        });
        page.on('console', (m) => {
          if (
            m.type() === 'warning' &&
            m
              .text()
              .startsWith(
                '[JavaScript Warning: "This site appears to use a scroll-linked positioning effect.'
              )
          )
            return;
          if (m.type() === 'error' || m.type() === 'warning') {
            console.error(m.type(), m.location(), m.text().slice(0, 300));
            errors.push(m.text());
          }
        });
        await page.route('**/favicon.ico', (route) => route.fulfill({ status: 204 }));
        for (let i = 0; i < 2; i++) {
          await page.goto(server.resolvedUrls.local[0]);
          await page.locator('.zg-cell[data-row="0"][data-col="0"]').first().waitFor();
          assert.deepEqual(
            await page.evaluate(() => {
              const grid = window.test.grid();
              grid.selection.selectCell(2, 1);
              grid.editing.startEdit({ row: 0, col: 1 }, 'edited');
              grid.editing.commitEdit();
              const edited = grid.getData(2, 1);
              grid.undoRedo.undo();
              return [
                window.test.alive(),
                grid.rows.toSourceIndex(0),
                grid.rows.getDisplayedRowCount(),
                grid.selection.isSelected(2, 1),
                edited,
                grid.getData(2, 1),
              ];
            }),
            [1, 2, 2, true, 'edited', 'three']
          );
          await page.evaluate(() => window.test.update());
          await page.getByText('D', { exact: true }).first().waitFor();
          assert.equal(await page.evaluate(() => window.test.grid().getData(2, 0)), 'D');
          if (target === 'js' && !i) {
            const perf = await page.evaluate(async () => {
              const grid = window.test.grid();
              grid.sort.clear();
              grid.filter.clear();
              const rows = Array.from({ length: 100000 }, (_, i) => [String(i), 'Note ' + i]);
              const start = performance.now();
              grid.setData(rows);
              grid.refresh();
              const updateMs = performance.now() - start;
              const viewport = grid.scroll.getElement();
              const t = performance.now();
              for (let n = 1; n <= 20; n++) {
                viewport.scrollTop = n * 100000;
                await new Promise(requestAnimationFrame);
              }
              await new Promise(requestAnimationFrame);
              return {
                updateMs,
                scrollMs: performance.now() - t,
                top: viewport.scrollTop,
                cells: document.querySelectorAll('.zg-cell').length,
                heap: performance.memory?.usedJSHeapSize,
              };
            });
            console.log(name, perf);
            assert.ok(perf.top > 0 && perf.cells > 0 && perf.cells < 500);
            assert.ok(perf.updateMs < 2000 && perf.scrollMs < 5000);
            if (perf.heap) assert.ok(perf.heap < 512 * 1024 * 1024);
          }
          assert.deepEqual(
            await page.evaluate(() => {
              window.test.stop();
              return [window.test.alive(), document.querySelectorAll('.zg-viewport').length];
            }),
            [0, 0]
          );
        }
        assert.deepEqual(errors, []);
        console.log('PASS', target, name, browser.version());
      } finally {
        await browser.close();
      }
    }
  } finally {
    await server.close();
  }
}
