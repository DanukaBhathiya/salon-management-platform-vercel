# 0001: Foundation toolchain

**Status:** Accepted for Phase 0, 2026-12-23

| Decision | Reason |
|---|---|
| Prisma pinned to 7.x | `prisma` 8 is a rewrite without `PrismaClient`, so moving to it would be a migration of its own. Version 7 is supported until June 2028. |
| Vitest instead of Jest | NestJS 12 is published as ES modules, and the frontend already uses Vite, so one test runner covers both. This replaces the brief's original choice of Jest. |
| TypeScript 6.0 | `typescript-eslint` does not support TypeScript 7 yet. |
| Redis for BullMQ | BullMQ 6 can also use PostgreSQL, but its documentation calls Redis the most battle-tested option. |
| npm `overrides` for `mysql2` and `effect` | Patches security advisories in the Prisma CLI's dependencies. Remove them once Prisma updates. |
