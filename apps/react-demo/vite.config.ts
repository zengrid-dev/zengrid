import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// The demo aliases the workspace packages to their TypeScript sources so it
// runs against the current code without requiring a prior package build.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: '@zengrid/react',
        replacement: fileURLToPath(new URL('../../packages/react/src/index.ts', import.meta.url)),
      },
      {
        find: '@zengrid/core',
        replacement: fileURLToPath(new URL('../../packages/core/src/index.ts', import.meta.url)),
      },
      {
        find: '@zengrid/shared',
        replacement: fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)),
      },
    ],
  },
  server: {
    port: 4316,
  },
  preview: {
    port: 4317,
  },
});
