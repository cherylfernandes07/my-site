import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Placeholders so nothing can reach the real database or Gemini.
    env: {
      DATABASE_URL: 'postgresql://test:test@db.invalid/test',
      GOOGLE_GENERATIVE_AI_API_KEY: 'test-key',
    },
  },
});
