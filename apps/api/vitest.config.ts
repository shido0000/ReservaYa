import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.{test,tests}.?(c|m)[jt]s?(x)'],
    setupFiles: ['./src/test/setup.ts'],
    globalSetup: ['./vitest.global-setup.ts'],
    testTimeout: 30000,
    hookTimeout: 120000,
  },
})
