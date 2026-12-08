# CLAUDE.md

Guidance for Claude Code (and humans) working in this repo. Also read `AGENTS.md`
(Next.js 16 notes: APIs differ from older versions; bundled docs live in
`node_modules/next/dist/docs/`).

## What this is
Internal tool for ordering pre-warmed Google / Microsoft mailboxes. Next.js 16 App
Router + TypeScript (strict), PostgreSQL via Prisma 6, a separate Node worker process.

## Commands
- `npm run setup` — start Postgres (docker, port 5434), migrate, seed
- `npm run dev` — web app on :3000 · `npm run worker` — provisioning worker
- `npm test` — unit + integration (needs the docker DB; uses database `mailbox_test`)
- `npm run test:unit` — no database needed
- `npm run typecheck` (runs `next typegen` first) · `npm run lint`
- New migration: `npx prisma migrate dev --name <change>`

## Layering rules (do not break these)
```
app/ (pages, route handlers)  ->  services/  ->  repositories/  ->  Prisma
                                     |
                                  domain/ (pure: state machine, errors, zod schemas)
worker/main.ts -> services/provisioningService -> providers/ (Strategy)
```
- Route handlers: authenticate, call one service method, return a DTO from
  `server/presenters`. No business rules, no Prisma calls.
- Components: render data from services; client components only call `/api/*`.
- Every order status change goes through `services/orderTransitions.ts#transitionOrder`
  (state-machine check + compare-and-set + audit row in one transaction). Never
  `update({ status })` directly.
- `domain/` must not import Prisma, Next or Node APIs.
- Errors: throw `AppError` (domain/errors.ts); `withErrorHandling` maps them to
  `{ error: { code, message, details } }`.

## Conventions
- Validation with zod in `domain/schemas.ts`; services parse raw input themselves.
- Worker safety relies on the DB: `FOR UPDATE SKIP LOCKED` claim, `lockedBy` fencing,
  lease heartbeat + reaper. Keep provider calls idempotent (mailbox id as key).
- Tests: unit tests for pure code in `tests/unit`, DB tests in `tests/integration`
  (they TRUNCATE tables, so they only ever point at `mailbox_test`).
- Small commits, conventional prefixes (feat/fix/test/docs/chore).
