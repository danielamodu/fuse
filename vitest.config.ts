import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/live-testnet.test.ts', '**/node_modules/**', '**/dist/**'],
    testTimeout: 30000,
  },
});
