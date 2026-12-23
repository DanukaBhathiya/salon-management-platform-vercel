# Salon Management Platform

Multi-tenant salon management and online booking SaaS. The product brief is
[salon-management-platform-vercel-ai-agent-brief.md](salon-management-platform-vercel-ai-agent-brief.md).

**Status:** Phase 0 (foundation). There are no salon features yet.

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
npm run dev                # API on http://localhost:3000
```

In separate terminals:

```sh
cd backend/salon-api && npm run dev:worker     # uses the compiled dist/ output
cd frontend/salon-web && npm ci && npm run dev # web app on http://localhost:5173
```

- Health: `GET /api/v1/health` (process) and `GET /api/v1/health/ready` (PostgreSQL and Redis)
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

- **Port in use:** PostgreSQL uses 5434 and Redis 6380. Change them in `docker-compose.yml` and `.env`.
- **Port 3000 in use:** the containerized API and `npm run dev` both use it. Stop one of them.
- **Missing `generated/prisma`:** run `npm run prisma:generate`.
- **npm "install scripts blocked" warning:** expected with npm 12. The project works without those scripts.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for hosting.
