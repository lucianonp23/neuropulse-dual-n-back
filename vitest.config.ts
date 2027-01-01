import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts so tests don't run the Tailwind and PWA plugins.
export default defineConfig({
  plugins: [vue()],
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
    restoreMocks: true,
  },
});
