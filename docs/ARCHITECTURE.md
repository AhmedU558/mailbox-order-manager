# Architecture

```
Browser ──► Next.js route handlers / server components ──► services ──► repositories ──► PostgreSQL
                                                              │                              ▲
                                                           domain (pure)                     │
Worker process (npm run worker) ──► ProvisioningService ──► providers (Google | Microsoft) ──┘
```

The web app and the worker share the service and repository code but run as
separate processes. They coordinate only through PostgreSQL, so any number of web
instances and workers can run.

## Data model
`users`, `orders`, `mailboxes` (one row per mailbox, own status), `order_audit_logs`
(one row per status change, including creation). `orders` has a unique index on
`(customerId, idempotencyKey)` and worker lease columns `lockedBy` / `lockedAt`.

## Design patterns

### 1. State machine (table-driven)
- **Where:** `src/domain/orderStateMachine.ts`; enforced by `src/services/orderTransitions.ts`.
- **What:** a `from -> [{ to, allowedActors }]` table. `assertTransition()` rejects
  anything not in the table with `INVALID_TRANSITION` (HTTP 409). Actors matter:
  only the worker may move `PENDING -> PROVISIONING -> ACTIVE/FAILED`, only an admin may
  retry `FAILED -> PENDING`, and the `SYSTEM` reaper may fail an abandoned order.
- **Why:** the rules live in one pure module that can be tested exhaustively
  (the unit test checks all 48 `from x to x actor` combinations).
  `transitionOrder()` is the single write path: state-machine check, compare-and-set
  `UPDATE ... WHERE id = ? AND status = <from>` and audit-log insert in one
  transaction. So an invalid or racing transition never reaches the table, and no
  transition is ever missing from the audit log.
- **Rejected:** a state-machine library (XState). It is built for UI and workflow
  orchestration and would add a dependency to express five edges. Also rejected:
  a Postgres trigger for the audit log. It is reliable, but the actor and reason
  would have to be passed through session variables, and the rule would be hidden
  from the TypeScript code and its tests.

### 2. Service layer + Repository
- **Where:** `src/services/*` (use cases), `src/repositories/*` (Prisma queries).
- **What:** route handlers and pages only authenticate, call one service method and
  map the result to a DTO (`src/server/presenters`). Services own the business
  rules: authorization by role and ownership, idempotency, transactions. Repositories
  own the queries and take a `Db` (client or transaction client), so services can
  compose them in one transaction.
- **Why:** it meets the "no business logic in route handlers or components" rule
  and keeps the logic testable without HTTP. The integration tests call
  `orderService` directly.
- **Rejected:** Next.js Server Actions as the main API. They would put mutations
  inside the React tree, and the brief asks for an API with consistent error
  responses that can also be driven from `curl` and tests. Also rejected:
  generic `Repository<T>` base classes. Prisma already is a typed data mapper, and
  thin, named query functions are easier to read.

### 3. Strategy (+ registry/factory) for mailbox providers
- **Where:** `src/providers/types.ts` (`MailboxProvider` interface),
  `googleWorkspaceProvider.ts`, `microsoft365Provider.ts`, `registry.ts`.
- **What:** the worker asks the registry for the strategy that matches
  `order.provider` and calls `createMailbox({ domain, address, idempotencyKey })`.
  Both mocks extend `SimulatedProvider` (a Template Method base: latency 50-150% of
  `PROVIDER_DELAY_MS`, a `PROVIDER_FAILURE_RATE` chance of failure, and idempotency
  per key). Subclasses only supply vendor-specific ids and error messages.
- **Why:** a real Google Admin SDK or Microsoft Graph client can be added without
  changing the worker. Tests inject a `RecordingProvider` through the same registry.
- **Rejected:** a `switch (order.provider)` inside the worker. It is simpler today,
  but every new vendor or test double would mean editing the worker.

### 4. Queue + worker using the database (transactional outbox style)
- **Where:** `src/services/provisioningService.ts`, `src/worker/main.ts`,
  `orderRepository.lockNextPending`.
- **What:** `PENDING` orders are the queue. A worker tick:
  1. **Claim:** in one transaction, `SELECT id ... WHERE status='PENDING' ORDER BY
     createdAt LIMIT 1 FOR UPDATE SKIP LOCKED`, then transition to `PROVISIONING` with
     `lockedBy = workerId`, `lockedAt = now()`, `attempts + 1`. SKIP LOCKED means two
     workers never get the same row, and they do not block each other.
  2. **Work:** provision every mailbox that is not yet `ACTIVE`, 5 calls in parallel.
     The mailbox id is the provider idempotency key. After each call the worker
     extends its lease (`heartbeat`).
  3. **Finish:** `PROVISIONING -> ACTIVE` if all mailboxes succeeded, otherwise
     `FAILED` with the errors as `lastError` and in the audit reason. The update is
     fenced on `lockedBy = workerId`.
  4. **Reap:** each tick also fails `PROVISIONING` orders whose lease is older than
     `WORKER_LEASE_MS` (worker crashed). If the old worker comes back, its fenced
     update matches 0 rows and its result is dropped (`LEASE_LOST`).
- **Why:** it needs no extra infrastructure. The order row is both the job and the
  source of truth, so the job and the state cannot disagree. The integration test
  runs 4 workers at once on 12 orders and asserts that every order is claimed once
  and every provider call is made once.
- **Rejected:** BullMQ/Redis or pg-boss. They are fine at scale, but they mean a
  second source of truth (job vs. order status) or another service to run, for a
  workload Postgres handles easily. Also rejected: `LISTEN/NOTIFY` instead of
  polling. It lowers latency but still needs polling as a fallback, so it is not
  worth it at a 1 s poll interval.

### 5. Idempotency key (idempotent receiver)
- **Where:** `orderService.createOrder`, unique index `orders(customerId, idempotencyKey)`.
- **What:** `POST /api/orders` requires an `Idempotency-Key` header (the form creates
  one UUID per form instance). The service stores a SHA-256 of the normalized
  payload. The same key with the same payload returns the existing order (`200`,
  `Idempotent-Replayed: true`). The same key with a different payload returns `422
  IDEMPOTENCY_KEY_REUSED`. Two concurrent first requests race on the unique index;
  the loser catches `P2002` and re-reads the winner. The test fires 10 in parallel.
- **Rejected:** deduplicating on `(customer, domain, provider, count)` within a time
  window. It guesses at intent, and it would block a customer who really wants a
  second identical order.

### 6. Smaller choices
- **Errors:** `AppError` with a code mapped to an HTTP status, and one
  `withErrorHandling` wrapper. Zod errors become `400 VALIDATION_ERROR` with
  per-field `details`.
- **Auth:** an HS256 JWT in an httpOnly cookie (`jose`), passwords hashed with bcrypt.
  Checked in each route handler (`requireUser`) and page (`requirePageUser`), not
  in middleware, so the check sits next to the code it protects. Customers asking
  for another customer's order get `404`, not `403`, so ids cannot be probed.
- **Retry granularity:** a retry re-provisions only the mailboxes that failed.
  Mailboxes that already succeeded keep their provider ids.

## Trade-offs and known gaps
- With a 20% failure rate **per provider call**, larger orders usually fail on the
  first attempt (P(all 10 succeed) ≈ 11%). Because retries only redo failed
  mailboxes, a few retries finish them. An automatic retry with backoff would be
  the next step; the brief asked for manual admin retry, so it is manual.
- The lease must be longer than the time between two heartbeats (one provider call).
  Defaults: 60 s lease, about 2 s per call.
- The mock provider keeps idempotency in memory, per worker process. A real provider
  keeps it on their side.
- No rate limiting or CSRF token. Cookies are `SameSite=Lax` and mutations are JSON
  `POST`s, which covers the basic CSRF case for an internal tool.
