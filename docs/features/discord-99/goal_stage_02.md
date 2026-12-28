# Stage 02 — Persist and safely deliver the Discord game on Vercel

## Goal statement

Connect the playable game to durable PostgreSQL storage and Discord REST so committed matches survive function restarts, simultaneous clicks cannot duplicate turns, and delivery failures recover from authoritative state. This stage is complete when isolated database tests and interaction integration checks demonstrate those properties and the deployable handler uses Vercel's supported continuation lifecycle.

## Context and inputs

- Read `docs/features/discord-99/feature.md`, `docs/features/discord-99/stages.md`, and the Stage 01 completion evidence.
- Primary requirements: R-03, R-05, R-07–R-11, R-13.
- Reuse the pure rules engine and explicit public/private projections from Stage 01.
- Proposed database: managed PostgreSQL, preferably Neon via Vercel Marketplace. Reuse an existing suitable database when authorized.
- Vercel supports WebSockets, but this design uses HTTP interactions. No Gateway process or socket transport is required.
- Actual Discord credentials, test guild, database, and deployment access are unverified. Never print credentials or treat their absence as permission to fabricate live success.

## Scope

Include database migrations, atomic actions, idempotency, revision checks, production storage configuration, supported after-response continuation, bot-owned public board delivery, controlled retries, and request-driven repair. No unattended scheduler or durable job queue is required for the timer-free MVP.

## Implementation tasks

1. Implement the PostgreSQL repository and migrations, including one-open-game-per-channel enforcement, schema versioning, game revision, processed interactions, public history, and board delivery metadata.
2. Make game mutation and interaction deduplication one transaction. Serialize conflicting actions by row lock or a tested equivalent. Validate current actor, hand ownership, status, and expected revision inside the transaction.
3. Validate deployment configuration. Require durable production storage and keep the test database explicitly separate.
4. Acknowledge signed interactions promptly, then run registered continuation with `waitUntil()` or a compatible `after()` implementation. Treat timeout before/after commit correctly.
5. Implement Discord REST transport and create an ordinary bot-owned canonical table. Edit that table using the bot token, independently of interaction-token lifetime.
6. Add coalesced publishing, dirty-state tracking, bounded rate-limit handling, latest-state rendering, and Refresh recovery. Recreate missing boards only for authorized participants; retain a canonical message identity.
7. Supply a test-guild command-registration script and installation instructions. Do not register commands or create external resources unless the implementation session authorizes those actions.
8. Add real database integration tests for concurrent joins, creates, moves, duplicate interaction IDs, restart recovery, and rollback on failure. Add fault injection at the transport boundary.

## Acceptance criteria

- **AC-02-01:** Given two requests for the same interaction or expected revision, at most one gameplay transition commits, including card draws and game creation. Covers R-03, R-05, R-09; AT-23–AT-25.
- **AC-02-02:** Given a committed match and a fresh process, all private and public state restores identically. Covers R-08; AT-26.
- **AC-02-03:** Given actor substitution, stale selections, or unexpected channel/game context, the server rejects the action without unauthorized state changes or private disclosure. Check moderator cancellation authority at confirmation. Covers R-09, R-10; AT-13, AT-15, AT-22, AT-27, AT-37, AT-40.
- **AC-02-04:** Given slow dependencies, the handler acknowledges inside Discord's deadline and uses registered continuation; response privacy and committed outcomes remain correct. Covers R-07; AT-28, AT-29.
- **AC-02-05:** Given Discord edit failure, reversed completion order, or a deleted board, authoritative state remains correct and an authorized refresh converges to the latest canonical board. Covers R-11; AT-30, AT-31, AT-33.
- **AC-02-06:** Given a game older than fifteen minutes, new interactions and bot-authenticated public edits continue to work. Covers R-07, R-11; AT-32.
- **AC-02-07:** Given absent production storage configuration, startup/requests fail clearly instead of silently losing games in an in-memory store. Covers R-08, R-13.

## Verification

- Run integration tests against an isolated PostgreSQL instance specified by `TEST_DATABASE_URL`. Do not point destructive fixture setup at the ordinary production database.
- Use overlapping requests from separate connections to test real transaction behavior, not only a mocked repository.
- Inject Discord 429, transient network failure, deleted-message, and permission-denied outcomes. Verify no repeat mutation and a correct dirty/recovery state.
- Test both failure before commit and failure after commit. Acknowledgement alone must never be counted as a successful move.
- Measure acknowledgement independently of continuation completion. Distinguish local measurement from a live Vercel observation.
- Test bot-authenticated edits without using a creation interaction token. A live long-game check remains open until actually observed.
- Run the relevant unit/type-check/build gates and record exact results. If PostgreSQL or platform access is unavailable, mark those criteria unverified and finish the unblocked implementation and setup instructions.

## Completion handoff

**Latest verification.** Both PostgreSQL 17.12 integration tests passed with migrations 001 and 002, including a full match across pools and obsolete board isolation. See [current evidence](evidence.md#latest-local-verification).

### Earlier handoff

Status: **PostgreSQL and transport checks passed locally. Live verification outstanding.** Migration 001 and ruleset 1. npm run test:local passed against isolated PostgreSQL 17.12 with separate pools, rollback, duplicate and conflicting actions, fresh-instance restore, missing boards and late edits. npm test passed 10 groups including mocked 429, 403, 404, network and 5xx outcomes. npm run lint, npm run typecheck and npm run build passed after splitting a pool assignment. No external credentials configured. AC-02-04 and AC-02-06 still require Vercel and live long-game evidence. See evidence.md and README.md for environment names and setup.

See [evidence](evidence.md) and [setup](../../../README.md). Resume with an authorized Discord test guild, managed database, Vercel project and human test accounts. Complete the outstanding live checklist only.

## Codex execution prompt

Implement Stage 02 from `docs/features/discord-99/goal_stage_02.md`. Read `docs/features/discord-99/feature.md`, `docs/features/discord-99/stages.md`, the Stage 01 handoff, and applicable AGENTS.md first. Confirm prerequisites against current code, complete the scoped changes and meaningful verification, and update this handoff and the roadmap. Preserve unrelated work. Report unmet acceptance criteria explicitly.
