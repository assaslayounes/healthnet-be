import { defineConfig } from 'vitest/config';
// القاعدة بعيدة (Clever Cloud)، فنرفع المهل حتى لا تفشل الاختبارات عند بطء الشبكة
export default defineConfig({ test: { fileParallelism: false, testTimeout: 30_000, hookTimeout: 60_000, setupFiles: ['dotenv/config'], env: { DB_POOL_SIZE: '1' }, globalSetup: ['./tests/globalSetup.ts'] } });
