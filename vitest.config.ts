import { defineConfig } from 'vitest/config';

const includeLive =
  process.env.npm_lifecycle_event === 'test:live' || process.env.VITEST_LIVE === '1';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: includeLive
      ? ['**/node_modules/**', '**/dist/**']
      : ['tests/live-testnet.test.ts', '**/node_modules/**', '**/dist/**'],
    testTimeout: 30000,
  },
});
