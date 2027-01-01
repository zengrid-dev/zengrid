// Run the literal, compiled guide alongside a minimal application entry point.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build, preview } from 'vite';
import { chromium, firefox, webkit } from '@playwright/test';

const bootstrap = {
  angular: `import 'zone.js';
    import '@angular/compiler';
    import {bootstrapApplication} from '@angular/platform-browser';
    import {Orders} from './guide/orders-angular.js';
    bootstrapApplication(Orders);`,
  vue: `import {createApp} from 'vue';
    import {Orders} from './guide/orders-vue.js';
    createApp(Orders).mount('#orders');`,
  react: `import {createRoot} from 'react-dom/client';
    import {createElement} from 'react';
    import {Orders} from './guide/orders-react.js';
    createRoot(document.getElementById('orders')).render(createElement(Orders));`,
  javascript: "import './orders-javascript.js';",
  typescript: "import './guide/orders-typescript.js';",
};

export async function testGuides(root, framework, key) {
  const platforms = framework === 'js' ? ['javascript', 'typescript'] : [framework];
  const input = [];
  for (const platform of platforms) {
    const angular = platform === 'angular';
    const styles = angular
      ? "import '@zengrid/core/styles.css';" + (key ? "import '@zengrid/enterprise/styles.css';" : '')
      : '';
    if (key) {
      const file = join(root, platform === 'javascript' ? '' : 'guide', 'orders-' + platform + '.js');
      writeFileSync(file, readFileSync(file, 'utf8').replace('YOUR_LICENSE_KEY', key));
    }
    const path = join(root, platform + '.html');
    input.push(path);
    writeFileSync(
      path,
      '<!doctype html><body><app-orders></app-orders><div id="orders"></div>' +
        '<script type="module">' +
        styles +
        bootstrap[platform] +
        '</script></body>'
    );
  }
  const config = { root, configFile: false, logLevel: 'error' };
  await build({ ...config, build: { minify: false, rollupOptions: { input } } });
  const server = await preview({ ...config, preview: { host: '127.0.0.1', port: 0 } });
  try {
    for (const engine of [chromium, firefox, webkit]) {
      const browser = await engine.launch();
      try {
        for (const name of platforms) {
          const page = await browser.newPage();
          const errors = [];
          page.setDefaultTimeout(10000);
          page.on('pageerror', (error) => {
            errors.push(error.message);
            console.error(error.message);
          });
          await page.goto(server.resolvedUrls.local[0] + name + '.html');
          if (framework !== 'js') await page.getByText('Ship A').click();
          const cell = page.locator('.zg-cell[data-row="0"][data-col="1"]').first();
          await cell.filter({ hasText: 'Shipped' }).waitFor();
          assert.equal(await cell.innerText(), 'Shipped');
          await cell.dblclick();
          const editor = page.locator('input:visible').first();
          await editor.fill('Delivered');
          await editor.press('Enter');
          await page.locator('.zg-cell').filter({ hasText: 'Delivered' }).first().waitFor();
          assert.deepEqual(errors, []);
          console.log('PASS guide', name, engine.name());
          await page.close();
        }
      } finally {
        await browser.close();
      }
    }
  } finally {
    await server.close();
  }
}
