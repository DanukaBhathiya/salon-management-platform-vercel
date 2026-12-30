# Salon Management Platform

Multi-tenant salon management and online booking SaaS. The product brief is
[salon-management-platform-vercel-ai-agent-brief.md](salon-management-platform-vercel-ai-agent-brief.md).

**Status:** Phase 6 (production readiness), the last planned phase. Nothing is deployed yet. Customers can find a published salon, book with or without an
account, and cancel or move the booking. They get emails about it, and a reminder. Salons work with
appointments, customers, staff, services, branches, reports and an activity log. Plans limit what a salon can
add, and Super Admins manage salons, plans and payments. Text messages, online payments and reviews are not built.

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

- Health: `GET /api/v1/health` (process), `/health/ready` (PostgreSQL and Redis) and `/health/operations` (worker and email)
- Outgoing email is caught locally: http://localhost:8026
- API documentation: http://localhost:3000/api/docs when `SWAGGER_ENABLED=true`

To open the Super Admin console at `/admin`, register, confirm the email address, then run
`npm run admin -- grant you@example.com` in `backend/salon-api` after `npm run build`.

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
| `npm run test:load` | Needs the containers. See the [runbook](docs/RUNBOOK.md) | No |

## Troubleshooting

- **Port in use:** PostgreSQL uses 5434, Redis 6380, storage 5010, and mail 1026 and 8026. Change them in `docker-compose.yml` and `.env`.
- **Port 3000 in use:** the containerized API and `npm run dev` both use it. Stop one of them.
- **"Invalid environment configuration":** compare your `.env` with `.env.example`, which gained storage settings in Phase 2 and
  `BOOKING_LINK_SECRET` in Phase 3.
- **Sign-in fails with "untrusted site":** Vite picked another port because 5173 was busy. Free it, or add the
  new address to `FRONTEND_ORIGIN` and `WEB_APP_URL`.
- **Missing `generated/prisma`:** run `npm run prisma:generate`.
- **npm "install scripts blocked" warning:** expected with npm 12. The project works without those scripts.

See [docs/SECURITY.md](docs/SECURITY.md) for sign-in, roles and tenant isolation,
[docs/ADR](docs/ADR) for important decisions such as how double booking is prevented, and
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for hosting. For running it in production there are the
[runbook](docs/RUNBOOK.md), the [acceptance test](docs/UAT.md) and the [personal data](docs/PRIVACY.md) overview.
