import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/',
  build: {
    target: 'es2022',
    // DEV_PAGES=1 (e2e only) also builds the dev galleries; VITE_DEV_PAGES=1 turns on the engine test hooks
    rollupOptions: { input: { main: 'index.html', ...(process.env.DEV_PAGES ? { controls: 'dev/controls.html', feedback: 'dev/feedback.html' } : {}) } },
  },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'] },
});
