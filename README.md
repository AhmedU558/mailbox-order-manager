# Mailbox Order Manager

> **Demo video (2 min):** [docs/demo.mp4](docs/demo.mp4). Customer creates an order (one success, one failure),
> admin filters, reads the audit log and retries, then the test suite runs.
> For a predictable recording the second order ran with the mock failure rate at 100%; the default is 20%.

Internal tool for a company that sells pre-warmed Google Workspace and Microsoft 365
mailboxes. Customers order mailboxes for a domain. A background worker provisions
them through a (mocked) provider. Admins watch every order, read its audit log and
retry failures.

**Stack:** Next.js 16 (App Router, TypeScript strict) · PostgreSQL 16 · Prisma 6 · zod ·
Vitest · Tailwind. Design notes: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). How it
was built with Claude Code: [docs/AI_WORKLOG.md](docs/AI_WORKLOG.md).

## Requirements
- Node.js 20.12+ (tested on 24) and npm 10+
- Docker (for PostgreSQL). The database listens on host port **5434**, so it does
  not clash with a local Postgres on 5432.

## Setup (about 3 minutes on a clean clone)
```bash
git clone <repo-url> mailbox-order-manager && cd mailbox-order-manager
npm install
cp .env.example .env            # Windows PowerShell: Copy-Item .env.example .env
npm run setup                   # docker compose up, prisma migrate deploy, seed
```
`npm run setup` runs three steps you can also run one by one: `npm run db:up`,
`npm run db:migrate`, `npm run db:seed`.

## Run
Use two terminals:
```bash
npm run dev       # web app at http://localhost:3000
npm run worker    # provisioning worker (safe to start several)
```
For a production build: `npm run build && npm start`.

### Logins (seeded)
| Role     | Email               | Password    |
|----------|---------------------|-------------|
| Admin    | admin@example.com   | admin123    |
| Customer | alice@example.com   | customer123 |
| Customer | bob@example.com     | customer123 |

### Try it
1. Sign in as alice and create an order (for example `acme.io`, Google, 2 mailboxes).
   The detail page refreshes itself while the worker runs: `PENDING -> PROVISIONING
   -> ACTIVE`, or `FAILED`. About 20% of provider calls fail, so create a few orders
   to see both outcomes.
2. Sign in as admin. Filter by status `FAILED` and press **Retry**. The order goes
   back to `PENDING`, and only the mailboxes that failed are provisioned again. Open
   the order to see the full audit log.

Worker tuning lives in `.env`: `PROVIDER_DELAY_MS` (default 2000),
`PROVIDER_FAILURE_RATE` (0.2), `WORKER_POLL_INTERVAL_MS` (1000), `WORKER_LEASE_MS` (60000).

## Tests
```bash
npm test          # all tests; needs the docker DB (uses a separate database, mailbox_test)
npm run test:unit # unit tests only, no database
npm run typecheck && npm run lint
```
- **Unit:** state machine (all 48 from/to/actor combinations), zod schemas, provider mocks.
- **Integration (real Postgres):** order creation, idempotent replay, 10 concurrent
  requests with one key, key reuse with a different payload, ownership checks.
  Worker: 4 concurrent workers never process an order or a provider call twice;
  failure, admin retry that only redoes failed mailboxes, exact audit trail;
  lease reaping and fencing of a stale worker.

## API
All errors look like `{ "error": { "code", "message", "details?" } }`.

| Method & path                 | Who      | Notes |
|-------------------------------|----------|-------|
| `POST /api/auth/login`        | anyone   | `{ email, password }`, sets an httpOnly cookie |
| `POST /api/auth/logout`       | anyone   | |
| `GET /api/orders`             | signed in| `?status=&provider=&page=&pageSize=`. Customers see their own orders, admins see all |
| `POST /api/orders`            | customer | Header `Idempotency-Key` (8-128 chars) required. Body `{ domain, provider: "google"\|"microsoft", mailboxCount: 1-50 }`. `201` when created, `200` + `Idempotent-Replayed: true` on replay, `422` if the key was used with a different body |
| `GET /api/orders/:id`         | owner/admin | Includes mailboxes and audit log. Other customers get `404` |
| `POST /api/orders/:id/retry`  | admin    | `FAILED -> PENDING`. Any other state returns `409 INVALID_TRANSITION` |

## Project layout
```
prisma/              schema, migrations, seed
src/domain/          pure rules: state machine, errors, zod schemas
src/repositories/    Prisma queries
src/services/        use cases: orders, auth, transitions, provisioning
src/providers/       MailboxProvider strategy: Google and Microsoft mocks, registry
src/worker/main.ts   worker process entry point
src/server/          prisma client, session auth, HTTP error mapping, DTOs
src/app/             pages and thin route handlers
tests/unit, tests/integration
```

## Known limitations
- Providers are mocks; there is no real Google or Microsoft API integration.
- A retry is manual (admin). There is no automatic retry or backoff.
- At 20% failure per call, large orders usually need one or more retries (see ARCHITECTURE.md).
- Status updates in the UI use polling (`router.refresh()` every 2-3 s), not push.
- Demo auth only: seeded users, no sign-up, no password reset, no rate limiting on login.
- A provider call that hangs longer than `WORKER_LEASE_MS` can let the reaper fail an
  order while the call is still running. Fencing keeps the data consistent, but the
  order shows `FAILED` until someone retries it.
