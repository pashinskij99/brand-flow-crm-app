import { defineConfig } from 'vitest/config';

const database = new URL(process.env.TEST_DATABASE_URL ?? 'about:blank');
if (!['localhost', '127.0.0.1', '[::1]'].includes(database.hostname) ||
    !/^\/[\w-]+[-_]test$/.test(database.pathname) ||
    [...database.searchParams.keys()].some(key => key !== 'schema')) {
  throw new Error('Set TEST_DATABASE_URL to a disposable local database ending in -test or _test');
}

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    // All e2e specs share one PostgreSQL test database with
    // truncate-based cleanup, so they must not run in parallel.
    fileParallelism: false,
    env: {
      DATABASE_URL: database.href,
    },
  },
});
