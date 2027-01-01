import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

const at = (path: string) => fileURLToPath(new URL('../../' + path, import.meta.url));
export default defineConfig({
  plugins: [vue()],
  resolve: {
    dedupe: ['vue'],
    alias: {
      '@zengrid/vue': at('dist/vue/index.esm.js'),
      '@zengrid/core/styles.css': at('packages/core/dist/src/styles.css'),
      '@zengrid/core': at('packages/core/dist/index.esm.js'),
      '@zengrid/shared': at('packages/shared/dist/index.esm.js'),
      '@zengrid/engine': at('packages/engine/dist/index.esm.js'),
    },
  },
  server: { port: 4326 },
  preview: { port: 4327 },
});
