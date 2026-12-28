# Release evidence · Discord 99

Local candidate, 28 December 2026. No command registration, live database migration, Vercel deployment or Discord client session was performed. No application credentials or hosted database connection were available in the project environment.

## Latest local verification

Rechecked the existing candidate on Ubuntu under WSL with Node 24.21.0 and npm 11.19.0. The supplied rules and defaults are unchanged.

- Stage 01. src/http.ts rejects malformed signed card and choice controls. src/flow.ts checks rematch revisions. The targeted game and journey run passed 12 tests before the final copy changes.
- Stage 02. src/delivery.ts prevents obsolete controls from publishing the current game. tests/database.integration.ts verifies this across rematches and plays a full three-player match through alternating PostgreSQL pools. It checks state before each turn and after previews.
- Stage 03. src/ui.ts and tests/game.test.ts cover bilingual recovery, rematch guidance and the difference between a stale table and an expired hand. Traditional Chinese now explicitly says that J hands play to the next seat.

| Final command | Local observation |
| --- | --- |
| npm run lint | 16 files clean |
| npm run typecheck | Passed |
| npm test | 18 passed, zero skipped or failed. Synthetic deferred response took 2.80 ms in one sample with continuation held pending. |
| npm run test:local | Both integration tests passed via npm run test:integration on disposable PostgreSQL 17.12 with migrations 001 and 002. Discord REST simulated. |
| npm run build | Passed. The compiled interaction endpoint exported a fetch function. |
| npm run --silent register -- --dry-run | Parsed /99 with ten subcommands. No registration request. |
| git diff --check | Passed |

No hosted connection or Discord test credentials were configured. No external deployment or account changes were made. The live checklist below still applies.

### Independent review of changes since 3b72c4e

- Standards. Deployment and integration tests now share scripts/migrations.ts. The component parser checks each supplied physical card against the deck once.
- Spec. Competing cancellation confirmations produce one commit and one stale response. A delayed 5 preview rebuilds eligible targets after a departure. Obsolete buttons explain the state change and include /99 table recovery even when the saved board link may be broken. Regression checks cover AT-15, AT-24 and AT-33.

## Earlier independent review follow-up

Reviewed root commit c335fe4 against the specification, maintainability guidelines and PostgreSQL recovery requirements. The fixes require migration 002 before deployment. No live service access was used.

- The delivery path rereads the game before returning hands and previews. The integration test pauses a board edit, commits a forfeit from another connection and checks the delayed reply for returned cards and play controls.
- History and pagination retain their game ID across rematches. Redelivery acknowledges the recorded outcome and revision without reviving obsolete controls. No-game rules receipts also replay correctly.
- The start probe uses bounded Discord retries and a shared PostgreSQL cooldown. Boardless lobbies reject unrelated publishers. A recovered message ID is saved and edited with fresh state before the rendered revision advances.
- Command registration and parsing share one command list. The application rejects completed component actions without a revision.
- Verification after fixes on the same local environment passed `npm run lint`, `npm run typecheck`, `npm test` (15 tests), `npm run test:local` (PostgreSQL 17.12), `npm run build` and `npm run register -- --dry-run` (10 subcommands). The live checklist remains outstanding.

## Original candidate checks

Ubuntu under WSL, Node 24.21.0, npm 11.19.0. No pre-existing application, package manifest or AGENTS.md was found. The handoff specification remains unchanged.

| Command | Observed result |
| --- | --- |
| `npm ci` | 51 packages installed, zero reported vulnerabilities. npm warned about install scripts for esbuild and the local PostgreSQL binary. Both worked here. |
| `npm run lint` | Biome passed on 14 files. |
| `npm run typecheck` | TypeScript passed. |
| `npm test` | 13 passed, zero skipped or failed. Includes 35 seeded matches and two signed HTTP button journeys with simulated users. The final local deferred response took 2.73 ms with continuation completion held pending. This single sample excludes network and cold starts. |
| `npm run test:local` | Invoked `npm run test:integration` against a temporary PostgreSQL 17.12 server. One integration suite passed, including separate pools and a fresh Node process. Uses migration 001 and game version 1. Discord transport simulated. |
| `npm run build` | TypeScript emitted the project successfully. Local import of dist/api/interactions.js exposed a fetch function. No hosted build observed. |
| `npm run register -- --dry-run` | Generated one guild command with ten subcommands. No API call. |

## Coverage by scenario

The game and payload checks are in tests/game.test.ts and tests/journey.test.ts. REST failure tests are in tests/delivery.test.ts. Database tests are in tests/database.integration.ts. All client interactions below are synthetic unless explicitly recorded in the live checklist.

| AT | Evidence and scope |
| --- | --- |
| 01 | Seeded games span 2–8 players, five cards, legal initial turn and full deck. |
| 02–04 | Ace to 99, illegal 2 at 98 and all ordinary ranks over 0–99. Rejections preserve the input. |
| 05–07 | Both signs at every total for 10 and Q. Signed effect examples and disabled Q addition at 90. |
| 08–09 | K from zero and 99, J replacement and advance. |
| 10–12 | Two- and four-seat reverse, targeted C followed by D. |
| 13–15 | Self, spectator, departed and mismatched game denied. Back, stale sign and target refresh checked. |
| 16–18 | Consecutive ordinary-only hands at 99, private returns, last survivor wins before legality check. |
| 19–20 | Exhaustion with discard and returns, retained top card, empty-source rejection, seeded plays across every rank. |
| 21–22 | Current and non-current forfeits, host transfer, rejected start, cancel, hand and play. |
| 23–25 | PostgreSQL overlapping creates, eight competing joins into one occupied lobby, duplicate start and play, two same-revision moves. Failed receipt insert rolls back deal. |
| 26 | Fresh Node process compared the complete restored match after a committed play. Hosted restart pending. |
| 27 | Hidden identities excluded from public board, spectator payloads and eliminated actor response. Account-level visibility pending. |
| 28–29 | Raw-body tamper rejection, signed PONG, ephemeral defer and private-message update, pending continuation measurement. Vercel delivery pending. |
| 30–31 | Injected post-commit failures, edit during advancement, expired lease and late completion. Refresh restored the current rendered revision without replaying the move. |
| 32 | Mock request checked bot authorization and channel path independent of interaction token. Live elapsed-time check pending. |
| 33 | Simulated deletion, spectator denial, competing participant repairs, persisted replacement ID and rejection of obsolete controls. Live deletion pending. |
| 34 | Terminal plays rejected. Fresh rematch seats only its requester. |
| 35 | Signed English and Traditional Chinese matches use rendered custom IDs, limits and choice controls. Desktop and mobile layout unverified. |
| 36 | Seeded sequences check card identity, hand sizes, turn validity, range and unique winner after transitions. |
| 37–38 | Owner refresh, no former hand, duplicate join, lobby departure and cancellation, rematch conflict. |
| 39 | A selects D at 99. D and then A leave after the ordinary replacement. B becomes current, no surrendered cards in A's response. |
| 40 | Moderator confirmation, loss of permission before confirmation and ordinary spectator denial. |

## Live checklist

All rows remain **unobserved**. Record deployment ID, client versions, date and results here when authorized. Keep hands and tokens out of screenshots and reports. Follow the [installation guide](../../../README.md) first.

- [ ] Apply migrations 001 and 002 to the target managed database. Verify TLS, pooler, role access, region and restoration after a new deployment.
- [ ] Deploy on Vercel, save the interaction URL, verify signed PING, register /99 in a private guild, observe acknowledgement within three seconds and successful work after response.
- [ ] Complete a match with three or more humans. Check two owners and a spectator for private hand isolation and verify moderator cancellation and rematch.
- [ ] Check both languages on desktop and mobile, including all specials, sign and target, Back, stale hand, disabled choices, rules, history, forfeit and winner screens.
- [ ] Separately verify two-player reverse. Keep a game open over fifteen minutes, use a new interaction and confirm the same bot-owned message updates.
- [ ] Delete a test board, check spectator denial and participant repair, verify old controls and restore any test permission overrides.

Live dependencies block final sign-off on AC-02-04 and AC-02-06 and the client, installation and human checks of AC-03-01 through AC-03-04. AC-03-02 has local behavior evidence. AC-03-05 is covered by this record.

## Activity verification

The optional [graphical table](activity.md) passed Node 24 lint, type checking, production build, 21 unit/journey tests and 3 local PostgreSQL checks. The integration test races two identical Activity submissions against a bot move on the same revision and verifies a single human play. Signed fixtures cover invalid authentication, expired credentials, channel isolation and private hands.

Local headless Chromium checks used the CPU preview at 1024 × 740 in English and 360 × 740 in Traditional Chinese. Both completed start, keyboard selection, back, reload, rules dialog, legal plays, winner and rematch without horizontal overflow during play.

After review, the PostgreSQL test also verified that an overlapping forfeit triggers a second board edit with the latest revision. In both Chromium layouts, a simulated revision change kept rules open. A subsequent 401 closed the dialog, cleared the hand and stopped polling.

Live Discord launch, proxy authentication, Vercel routing and two-account testing remain unverified. Follow the [setup and live checks](../../../README.md#enable-in-a-test-guild). The SDK currently installs Zod 3.25.76 in the client dependency tree. npm audit flags [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) with no compatible SDK fix reported. The API uses the project's separate Zod 4 dependency.
