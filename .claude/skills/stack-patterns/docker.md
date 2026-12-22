# Docker patterns

## Multi-stage image for one app of the pnpm monorepo
```dockerfile
# apps/api/Dockerfile  (build from the repository root: docker build -f apps/api/Dockerfile .)
# Pin the Node major (same as .nvmrc); Dependabot updates the tag.
FROM node:24-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/ packages/
RUN pnpm install --frozen-lockfile --ignore-scripts --filter api...
COPY apps/api apps/api
RUN pnpm --filter api build && pnpm --filter api deploy --prod /out

FROM node:24-alpine AS run
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:4000/health || exit 1
CMD ["node", "dist/server.js"]
```
- `pnpm deploy` copies the app with only its production dependencies; with pnpm 10 or later it needs `inject-workspace-packages=true` in `.npmrc` (or `--legacy`).
- `--ignore-scripts` keeps install hooks (such as husky's `prepare`) out of the image.
- `.dockerignore`: `node_modules`, `.git`, `.env*` (except `.env.example`), `coverage`, `.next`, `dist`.
- Next.js: `output: "standalone"` and copy `.next/standalone` plus `.next/static` and `public`.

## Compose for local development
```yaml
services:
  api:
    build: { context: ., dockerfile: apps/api/Dockerfile }
    env_file: apps/api/.env          # git-ignored; .env.example is committed
    ports: ["127.0.0.1:4000:4000"]
    depends_on: { db: { condition: service_healthy } }
  db:
    image: postgres:17-alpine
    environment: { POSTGRES_PASSWORD: postgres }   # local only
    ports: ["127.0.0.1:5432:5432"]
    healthcheck: { test: ["CMD-SHELL", "pg_isready -U postgres"], interval: 5s, retries: 10 }
```
- With Supabase use `supabase start` for the database instead of the `db` service; Compose then runs only our apps.
- Use `profiles: [tools]` for optional services so `docker compose up` starts only what everyone needs.
