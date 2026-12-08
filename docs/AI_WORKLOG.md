# AI worklog

Built with Claude Code (Claude Opus 5.5) in one session. The commit history shows the
order of the work: `git log --reverse`.

> **Note for the candidate:** the sections marked _[fill in]_ need your own words.
> The brief asks what **you** changed by hand and expects you to be able to explain
> every part. Review the code and edit this file before you submit.

## Planning approach
1. Read the brief and ranked the scope in the brief's priority order: order creation
   and state machine, provider and worker, admin retry and audit log, customer
   views, tests.
2. Settled the risky decisions before writing code:
   - **Idempotency:** a client `Idempotency-Key` plus a unique index, a payload hash
     to catch key reuse, and handling of the unique-violation race.
   - **Worker safety:** the DB is the queue. `FOR UPDATE SKIP LOCKED` for the claim,
     a lease with heartbeat, a reaper, and fencing on `lockedBy`, so "run it twice"
     is safe even when a worker crashes, not only when two run at once.
   - **One write path for status:** `transitionOrder()`, so the state machine and
     the audit log cannot be bypassed.
3. Built bottom-up, one commit per layer: schema, domain, services, worker, tests,
   API, UI. Each layer was typechecked before the next, and tests came before the UI.
4. Checked against the running app: curl for every API error path, then the full
   customer and admin flow in a browser.

## Key prompts
1. _"Do this task: <Drive link to the PDF brief>, using installed skills and MCPs."_
   Claude Code fetched the PDF, read it with the PDF skill and proposed the plan above.
2. _[fill in: your prompt that set the layering rules / CLAUDE.md, if you steer it again]_
3. _[fill in: e.g. "Prove the worker can't double-process: write a test with several concurrent workers."]_
4. _[fill in: e.g. "Review the API responses for anything internal that leaks."]_
5. _[fill in]_

## Where Claude Code was wrong, and the fix
1. **Next.js 16 prerendering.** The first layout read the session cookie in a
   Next-15 style. `next build` failed with "uncached or runtime data during
   prerendering" because Next 16 prerenders by default. Fix: read the bundled docs
   (`node_modules/next/dist/docs/messages/blocking-prerender-dynamic.md`) and wrap
   the header and page content in `<Suspense>` (commit `3c3939f`).
2. **Leaking internal columns.** The first route handlers returned Prisma rows as
   they were. Checking the curl output showed `requestHash`, `idempotencyKey`,
   `lockedBy` and `lockedAt` in API responses, and a missing-header error with an
   empty `path`. Fix: presenter DTOs and a named `Idempotency-Key` error (commit `ae4317d`).
3. **Typecheck before route types existed.** `tsc` failed on the global
   `PageProps` / `RouteContext` helpers, which Next generates. Fix: the
   `typecheck` script runs `next typegen` first.
4. **Dependency setup.** The npm 11 install-script policy skipped Prisma's
   postinstall, and `vitest@5` conflicted with the scaffold's `@types/node@20`. Fix:
   allow-list Prisma's scripts in `package.json#allowScripts` (so a clean clone
   works) and move to `@types/node@24`.
5. **README failed on a clean clone.** Building from a fresh `git clone`, as the brief
   requires, showed that `npm install` did not generate the Prisma client (dozens
   of TS errors), and that the fixed `container_name` in docker-compose clashed
   with another checkout. My working copy hid both. Fix: an explicit
   `postinstall: prisma generate` and no fixed container name. The clean-clone run
   was then repeated.
6. **Commit hygiene.** A commit labelled as tests also held the seed and npm
   scripts. The message was amended before pushing so it describes what is in it.

## What I changed by hand
_[fill in: honest list. If nothing yet, review the diff and change what you would
do differently; you will be asked to explain every part.]_

## Time per phase (wall clock, from commit timestamps)
| Phase | Time |
|-------|------|
| Read brief, plan, scaffold, install | ~8 min |
| DB schema, docker, migration | ~2 min |
| Domain, services, worker | ~3 min |
| Seed + unit/integration tests (33 passing) | ~2 min |
| API routes + UI, build fixes | ~3 min |
| Review: curl + browser walkthrough, DTO fix | ~3 min |
| Docs (README, ARCHITECTURE, this file) | ~5 min |
| **Total (AI session)** | **~26 min** |
| _[fill in: your review, demo recording, edits]_ | |
