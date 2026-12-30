# syntax=docker/dockerfile:1
FROM node:24-slim AS base
WORKDIR /app

FROM base AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# One-shot migration image: docker build --target migrate
FROM build AS migrate
USER node
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

FROM base AS production-deps
COPY package.json package-lock.json ./
# Omitting optional packages drops the Prisma CLI, which npm would otherwise keep
# as an optional peer of @prisma/client. It is only needed at build time.
RUN npm ci --omit=dev --omit=optional
# The image library's Linux binaries are optional packages too, but they are needed.
COPY --from=build /app/node_modules/@img ./node_modules/@img

# API by default. Run the worker with: node dist/worker.js
FROM base AS runtime
ENV NODE_ENV=production
# Package managers are not needed to run, and bring their own vulnerable packages.
RUN rm -rf /usr/local/lib/node_modules /opt/yarn* /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
COPY package.json ./
COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
