import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    setupFiles: ['dotenv/config', 'tests/setup/setup-next-navigation.ts', 'tests/setup/setup-redis.ts'],
    retry: 3,
    maxWorkers: '60%',
    bail: 1,
    // `date-fns` loads ~300 files per import, repeated in every test file: bundle it once
    deps: { optimizer: { ssr: { enabled: true, include: ['date-fns'] } } },
  },
  resolve: {
    tsconfigPaths: true,
  },
});
