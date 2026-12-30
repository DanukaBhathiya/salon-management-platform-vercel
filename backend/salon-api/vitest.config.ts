import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['src/**/*.spec.ts'] } },
      {
        test: {
          name: 'integration',
          include: ['test/**/*.int-spec.ts'],
          globalSetup: ['test/global-setup.ts'],
          // Each file starts a whole API and worker, so more would exhaust a small machine.
          maxWorkers: 4,
          testTimeout: 20_000,
          hookTimeout: 90_000,
        },
      },
    ],
  },
});
