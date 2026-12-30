# Salon Management Platform

Multi-tenant salon management and online booking SaaS. The product brief is
[salon-management-platform-vercel-ai-agent-brief.md](salon-management-platform-vercel-ai-agent-brief.md).

**Status:** Phase 2 (salon operations). An owner can add a business, set up its profile, photos,
branches, opening hours, services and staff, invite managers and employees, preview it and mark it as
published. Staff have working hours, breaks and leave. There is no public salon page or booking yet.

| Part | Location | Stack |
|---|---|---|
| Web app | `frontend/salon-web` | React, TypeScript, Vite, Tailwind CSS |
| HTTP API | `backend/salon-api`, `src/main.ts` | NestJS, Prisma |
| Worker | `backend/salon-api`, `src/worker.ts` | NestJS, BullMQ |

## Local setup

Requires Node.js 24 or later, and Docker.

```sh
cp .env.example .env
docker compose up -d --wait

cd backend/salon-api
npm ci
npm run build
npm run db:migrate:deploy
npm run storage:setup      # creates the file storage buckets
npm run dev                # API on http://localhost:3000
```

In separate terminals:

```sh
cd backend/salon-api && npm run dev:worker     # uses the compiled dist/ output
cd frontend/salon-web && npm ci && npm run dev # web app on http://localhost:5173
```

- Health: `GET /api/v1/health` (process) and `GET /api/v1/health/ready` (PostgreSQL and Redis)
- Outgoing email is caught locally: http://localhost:8026
- API documentation: http://localhost:3000/api/docs when `SWAGGER_ENABLED=true`

## Run the production containers locally

```sh
docker compose --profile app up --build -d --wait
docker compose exec worker node dist/queue/ping.js   # sends a test job through the worker
docker compose --profile app down
```

## Checks

| Command | `backend/salon-api` | `frontend/salon-web` |
|---|---|---|
| `npm run lint` | Yes | Yes |
| `npm run typecheck` | Yes | Yes |
| `npm test` | Unit tests | Component tests |
| `npm run test:integration` | Needs Docker | No |
| `npm run build` | Yes | Yes |

## Troubleshooting

- **Port in use:** PostgreSQL uses 5434, Redis 6380, storage 5010, and mail 1026 and 8026. Change them in `docker-compose.yml` and `.env`.
- **Port 3000 in use:** the containerized API and `npm run dev` both use it. Stop one of them.
- **"Invalid environment configuration":** compare your `.env` with `.env.example`, which gained storage settings in Phase 2.
- **Sign-in fails with "untrusted site":** Vite picked another port because 5173 was busy. Free it, or add the
  new address to `FRONTEND_ORIGIN` and `WEB_APP_URL`.
- **Missing `generated/prisma`:** run `npm run prisma:generate`.
- **npm "install scripts blocked" warning:** expected with npm 12. The project works without those scripts.

See [docs/SECURITY.md](docs/SECURITY.md) for sign-in, roles and tenant isolation, and
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for hosting.
