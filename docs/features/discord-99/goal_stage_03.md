# Stage 03 — Deliver a polished, installable game for friends

## Goal statement

Finish the Discord interface, English and Traditional Chinese copy, installation workflow, and release evidence so friends can understand and play the complete game on desktop and mobile. This stage is complete when the core flow is demonstrated in the actual Discord client, the deployment procedure is reproducible, and every required acceptance scenario has an honest evidence status.

## Context and inputs

- Read `docs/features/discord-99/feature.md`, `docs/features/discord-99/stages.md`, and earlier stage handoffs.
- Primary requirements: R-06, R-12, R-13; final integration of all requirements.
- Reuse the durable backend and canonical board recovery from Stage 02.
- Native Discord components are the selected interface. Do not expand into a graphical Activity or website to satisfy polish.
- Live guild/deployment access and human test accounts are unverified planning inputs. Missing access blocks specific live evidence, not all remaining work.

## Scope

Include refined public/private screens, complete localization, clear errors and confirmations, accessible mobile controls, command registration/setup guidance, deployment documentation, and final evidence. Preserve the explicitly chosen house rules and do not add speculative game modes.

## Implementation tasks

1. Refine the lobby, board, five-card hand, signed-value choices, rank-5 opponent selector, rules, history pagination, forfeit/cancel confirmation, and winner/rematch screens.
2. Finish English and Traditional Chinese dictionaries. Verify compact labels remain unambiguous; display total, direction, and current actor in text as well as color/icons.
3. Check component limits, two-step cancellation behavior, read-only out-of-turn hands, stale-panel recovery, and canonical-board links.
4. Complete README setup for Discord application/public key/bot token, guild install scopes and permissions, command registration, database migrations, and Vercel endpoint configuration. Provide placeholders only.
5. Document rate-limit and permission failures, absent storage configuration, missing-board recovery, private hand refresh, and the no-timer limitation.
6. Prepare a deployment candidate and inspect the final diff. Execute external registration/deployment only when authorized in the session and with available access.
7. Where authorized and accessible, observe a live multiplayer match and mobile/desktop flows. Record screenshots or concise observations without capturing tokens or other players' private data unnecessarily.
8. Reconcile all AT-01–AT-40 evidence; clearly separate engine tests, local HTTP simulation, real database tests, and live Discord/Vercel results.

## Acceptance criteria

- **AC-03-01:** Given desktop and mobile Discord in either supported language, users can create/join, retrieve a hand, play each kind of card, choose a sign/target, and read rules without inaccessible required controls. Covers R-06, R-12; AT-35.
- **AC-03-02:** Given a finished match, the result and explicit rematch flow are clear; leave/cancel actions require confirmation and stale screens offer recovery. Covers R-04–R-06, R-12; AT-14, AT-21, AT-34, AT-37, AT-38.
- **AC-03-03:** Given a fresh authorized environment, the documented process produces a working guild installation and Vercel interaction endpoint using durable storage and server-only secrets. Covers R-13 and the integration requirements.
- **AC-03-04:** Given at least three human test accounts and a separate two-player check, the actual Discord experience demonstrates a complete match, hidden hands, special-card selection, and the specified reverse behavior. Covers R-01, R-06, R-10, R-12.
- **AC-03-05:** The final handoff accounts for every acceptance scenario and names each blocked or unverified live check. It never presents fixtures as actual platform observations. Covers R-13.

## Verification

- Run final repository gates and targeted regression checks for UI changes; do not repeat broad testing without a concrete reason.
- Inspect actual Discord desktop/mobile layouts in both languages when possible. Payload snapshots alone cannot establish mobile usability.
- Verify hand privacy from two different player accounts and a spectator. Verify special-card choices in an isolated development game; no production cheat controls.
- Observe restart recovery and a bot-authenticated table update after the initial interaction-token lifetime when platform access permits.
- Keep a manual checklist with observed result, environment, and unresolved issues. Record a genuine blocker when test users or deployment authorization are unavailable.

## Completion handoff

**Latest verification.** Bilingual recovery and rematch copy verified locally. Lint, typecheck, 18 tests, two integration tests, build and registration dry run passed. Client sign-off remains open. See [current evidence](evidence.md#latest-local-verification).

### Earlier handoff

Status: **Candidate prepared. Live sign-off pending.** English and Traditional Chinese lobby, board, hand, sign, target, rules, paginated history, confirmations and result panels are implemented in src/ui.ts. Signed simulations completed both languages. Final npm test passed 13 groups, npm run test:local passed PostgreSQL 17.12, and lint, typecheck and build passed. No deployment or desktop/mobile observation. AC-03-01 through AC-03-04 need the live checks described in the evidence record. AC-03-05 is recorded.

See [evidence](evidence.md) and [setup](../../../README.md). Resume with an authorized Discord test guild, managed database, Vercel project and human test accounts. Complete the outstanding live checklist only.

## Codex execution prompt

Implement Stage 03 from `docs/features/discord-99/goal_stage_03.md`. Read `docs/features/discord-99/feature.md`, `docs/features/discord-99/stages.md`, earlier handoffs, and applicable AGENTS.md first. Confirm prerequisites against current code, complete the scoped changes and meaningful verification, and update this handoff and the roadmap. Preserve unrelated work. Report unmet acceptance criteria explicitly.
