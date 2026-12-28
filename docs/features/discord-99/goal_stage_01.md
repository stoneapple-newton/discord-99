# Stage 01 — Play a complete local match through Discord interactions

## Goal statement

Implement a complete local game slice so simulated Discord users can create a lobby, join, start, privately choose cards, and finish a correctly adjudicated match. Include a signed HTTP entry point and public/private component output. This stage is complete when deterministic interaction sequences and rules tests demonstrate the match lifecycle without exposing hidden cards.

## Context and inputs

- Read `docs/features/discord-99/feature.md` and `docs/features/discord-99/stages.md`.
- Primary requirements: R-01–R-07, R-10, R-13.
- The supplied rank effects are fixed. Section 2.2 contains proposed defaults to use unless the user amends them.
- No existing repository architecture or tooling was verified during planning. Inspect AGENTS.md, manifests, working-tree changes, and test conventions first.
- This stage may use an explicitly injected test store and fake Discord transport. Those are not deployable persistence or live Discord evidence.

## Scope

Include the exact rules engine, lobby and match lifecycle, action contracts, public/private projections, initial component renderers, signature verification, and local interaction harness. Provide a repository interface for durable storage and a transport interface for Discord REST so Stage 02 replaces test adapters without changing rules.

Production must fail clearly if durable storage is unavailable; it must never silently choose a test store. Live account setup, actual database durability, mobile layout validation, and Vercel delivery evidence belong to later stages.

## Implementation tasks

1. Establish a compatible TypeScript/Node project or use the existing repository. Add only dependencies that the selected implementation needs; commit the lockfile.
2. Model physical cards, the four card zones, immutable seats, direction, phases, revisions, and public events.
3. Implement legal-action enumeration and a pure transition function for all ranks, completed sign/target choices, replacement draws, reshuffling, elimination cascades, forfeit, host transfer, winner precedence, cancellation, and rematch creation.
4. Implement lobby commands and game action handlers against injected repository and transport interfaces.
5. Render the public lobby/table and the private hand/choice panels using Components V2. Use explicit projections and stable physical card IDs.
6. Implement the HTTP boundary: untouched body verification using a maintained library, signed PING/PONG, payload validation, and early acknowledgement. Test response flags and authorization using synthetic signed fixtures.
7. Build a local interaction harness that demonstrates a complete match and permits deterministic fixtures without adding a production cheat endpoint.
8. Supply the initial README, placeholder environment example, and runnable test/type-check/build scripts or existing equivalents.

Proposed paths: `src/game/`, `src/discord/`, `src/storage/`, `api/interactions.ts`, and `tests/`. Adapt these if the repository has a compatible structure.

## Acceptance criteria

- **AC-01-01:** Given 2–8 participants, creating, joining, and starting produces the prescribed seats, five private cards each, total zero, clockwise order, and a valid first actor. Covers R-01, R-02, R-05; AT-01, AT-38.
- **AC-01-02:** Given deterministic card fixtures, all rank effects, sign limits, targeting, and two-player reverse match the specification. Covers R-01, R-03; AT-02–AT-15.
- **AC-01-03:** Given unplayable hands, depletion, and confirmed departures, the game conserves cards and resolves replacement, elimination, host transfer, and the final winner correctly, including a cascade that returns to the actor who just played 5. Covers R-02, R-04; AT-16–AT-21, AT-36, AT-39.
- **AC-01-04:** Given a participant, spectator, or moderator interaction, renderers reveal only allowed information and require authorization before mutations; moderator cancellation never grants hand access. Covers R-04, R-06, R-10; AT-22, AT-27, AT-37, AT-40.
- **AC-01-05:** Given invalid and valid synthetic signatures, the HTTP handler rejects invalid input and acknowledges valid PING and actionable requests correctly. Covers R-07; AT-28 and local response-privacy checks.
- **AC-01-06:** Given a complete deterministic multi-player interaction sequence, the flow reaches FINISHED, rejects later plays, and creates an explicitly joined fresh rematch lobby. Covers R-04, R-05, R-13; AT-34, AT-38.

## Verification

- Use table-driven tests over all totals 0–99 for ordinary cards and both signs of 10/Q.
- Use deterministic scenario tests for reverse, targeted next player, repeated elimination, and sole-survivor precedence.
- Check conservation and turn/hand invariants over seeded valid action sequences.
- Inspect actual message payloads for private-state leaks and invalid V2 field combinations. Check Discord component and custom-ID limits.
- Exercise the HTTP boundary with synthetic valid and invalid signed payloads using established signing/verification libraries.
- Run the repository's available checks. If this is a new project, create the agreed scripts before running them.
- Record that a test store, fake transport, and synthetic signatures do not verify real database races, live Discord delivery, Vercel continuation, or mobile UI.

## Completion handoff

**Latest verification.** Signed component validation and stale rematch checks passed in the final 18-test run. See [current evidence](evidence.md#latest-local-verification).

### Earlier handoff

Status: **Local slice verified**. Node 24 in WSL. src game, flow, ui and http implement rules, Store and Transport contracts, Components V2 and raw Ed25519 verification. tests/game.test.ts runs deterministic simulated matches. npm test passed 7 groups after fixing the AT-39 replacement fixture (2.62 ms local defer). npm run typecheck and npm run build passed. npm run lint passed with one warning and informational suggestions. See evidence.md for final coverage. No platform observations.

See [evidence](evidence.md) and [setup](../../../README.md). Resume with an authorized Discord test guild, managed database, Vercel project and human test accounts. Complete the outstanding live checklist only.

## Codex execution prompt

Implement Stage 01 from `docs/features/discord-99/goal_stage_01.md`. Read `docs/features/discord-99/feature.md`, `docs/features/discord-99/stages.md`, and applicable AGENTS.md first. Confirm prerequisites against current code, complete the scoped changes and meaningful verification, and update this handoff and the roadmap. Preserve unrelated work. Report unmet acceptance criteria explicitly.
