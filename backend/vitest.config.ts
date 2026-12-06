import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/*.test.ts'],
    setupFiles: ['./src/test/setup.ts'],
    environment: 'node',
    testTimeout: 30000,
    hookTimeout: 30000,
    teardownTimeout: 30000,
    isolate: false,
    maxConcurrency: 1,
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL_TEST: 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public',
      DIRECT_URL_TEST: 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public',
      JWT_SECRET: 'test-secret',
    },
  },
})
