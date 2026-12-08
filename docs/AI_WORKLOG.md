# AI worklog

Built with Claude Code (Claude Opus 5.5) in one session. The commit history shows the
order of the work: `git log --reverse`.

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
The session was driven by a few short prompts. Most of the steering happened
through the plan and the review checks Claude Code ran, not through long instructions.

1. _"Do this task using installed skills and MCPs if needed: <Google Drive link to
   the PDF brief>"_. Claude Code downloaded the PDF, read it with the PDF skill,
   turned the brief into a 9-step plan (scaffold, domain, services, worker, API/UI,
   tests, docs, clean-clone check) and built it layer by layer.
2. _"Yes, push to GitHub"_. Created the private repo with the `gh` CLI and pushed
   `main` with the full commit history.
3. _"Fill in the AI worklog sections for me"_. Produced this file from the session's
   actual history: prompts, mistakes, commits and timings.
4. _"Record the demo video for me"_. A scripted Playwright recording of the real app
   and a live `npm test` run. It found the form bug in item 6 below.

Built-in checks that acted as steering inside the first prompt:
- the tests had to cover concurrency (10 parallel creates with one key, 4 parallel
  workers), not only the happy path;
- every API error path was exercised with curl, and the output was read critically
  (this is how the leaked columns were found);
- the full customer and admin flow was clicked through in a browser;
- the README was run on a fresh `git clone` before calling it done.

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
6. **Reused Idempotency-Key on the second order.** Recording the demo found a real bug.
   Next 16 keeps a page's client state alive across client-side navigation, so when a
   customer came back to "New order" the form still had `busy = true` and, worse, the
   previous order's Idempotency-Key. The next submit would have been treated as a
   replay of the first order. No test covered it because the tests call the service,
   not the browser form. Fix: rotate the key and reset the form only after a confirmed
   success. Retries after an error keep the same key, which is the point of it.
7. **Commit hygiene.** A commit labelled as tests also held the seed and npm
   scripts. The message was amended before pushing so it describes what is in it.

## What I changed by hand
Nothing. Claude Code wrote all of the code, tests and docs. My part was setting
the task, approving each step (including the GitHub push) and reviewing the
results. Every fix listed above was found by Claude Code's own checks (build,
typecheck, curl review, browser walkthrough, clean-clone run), not by me editing
files.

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
| Clean-clone verification + setup fix | ~5 min |
| Push to GitHub, finish this worklog | ~3 min |
| Scripted demo recording (Playwright), form bug fix | ~12 min |
| **Total** | **~46 min** |

The demo video was recorded by a Playwright script that drives the real app (captions and cursor added), and the time is counted above.
