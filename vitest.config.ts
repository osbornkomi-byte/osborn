import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    passWithNoTests: true,
    maxWorkers: 2,
    testTimeout: 30000,
    hookTimeout: 20000,
    include: [
      'tests/unit/**/*.test.ts',
      'tests/unit/**/*.spec.ts',
      'tests/integration/**/*.test.ts',
      'tests/integration/**/*.spec.ts',
    ],
    exclude: ['node_modules', 'dist', 'docs'],
    coverage: {
      reportsDirectory: './coverage',
      include: ['src/**/*.ts'],
      exclude: ['src/types/**'],
    },
  },
});
