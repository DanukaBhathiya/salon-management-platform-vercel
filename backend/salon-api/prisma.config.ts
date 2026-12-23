import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Local development keeps one .env at the repository root.
const envFile = '../../.env';
if (existsSync(envFile)) process.loadEnvFile(envFile);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Migrations use the direct/session connection, never the transaction pooler.
  // `prisma generate` needs no database, so the URL may be absent at build time.
  datasource: { url: process.env.DIRECT_URL ?? '' },
});
