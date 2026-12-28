# Codex goal — Build Discord 99 on Vercel

## Copy-ready goal

Build a complete first release of **99 / 九十九**, a multiplayer card game played directly inside a Discord server, following `docs/features/discord-99/feature.md` as the authoritative specification.

If the specification was supplied as `discord-99-spec.md`, first place an unchanged copy at that repository path. If the handoff archive was supplied, extract its `docs/features/discord-99/` directory into the project. Read applicable AGENTS.md instructions and inspect the working tree before editing. Preserve unrelated work. This is a greenfield proposal unless the repository proves otherwise; adapt compatible existing conventions.

### Required outcome

Two to eight friends can create and join a lobby, start a game, see a shared table, retrieve their own private five-card hand, play with buttons and menus, and finish a match with one winner. The backend is deployable to Vercel and authoritative game state survives restarts in PostgreSQL.

Use the exact user-specified rank effects: A/1, 2, 3, 6, 7, 8, and 9 add their number; 4 reverses; 5 chooses the next player; 10 is +10 or −10; J passes; Q is +20 or −20; K sets the total to 99. Start at total zero and never exceed 99.

The specification explicitly proposes the missing house rules: draw one replacement after every successful play, keep totals in 0–99, eliminate a player with no legal move without resetting the total, let the last active player win, and restrict 5 to another active player without changing direction or seat order. Use these working defaults unless I amend them; do not substitute another variant of 99. Keep this decision list visible in the README.

### Implementation scope

1. Implement a pure, tested TypeScript rules engine with all 52 unique cards, direction and targeting semantics, replacement draws, private returned cards, reshuffling, forfeit, elimination cascades, and winner precedence.
2. Implement a Discord HTTP interaction endpoint on Node.js/Vercel. Validate raw-body signatures with an established library, support PING, and acknowledge interactions within Discord's deadline.
3. Build native Discord Components V2 screens: lobby, public board, private hand, sign/target selection, rules, history, confirmations, and result/rematch flow. Support English and Traditional Chinese and usable mobile layouts.
4. Persist authoritative state in managed PostgreSQL. Use atomic mutations, state revisions, and unique interaction IDs to prevent duplicate draws or simultaneous plays. Keep in-memory stores confined to tests.
5. Create a canonical bot-owned public board and edit it with the bot token. Repair failed or deleted boards from current database state. Do not rely on a fifteen-minute interaction token for a whole match.
6. Keep all hands, replacement cards, private returned cards, and future deck order out of public messages, public history, logs, and spectator responses. Recheck ownership, actor, turn, status, and revision on the server.
7. Provide migrations, a lockfile, meaningful automated tests, `.env.example`, a command-registration script, and exact local/Discord/database/Vercel setup instructions.

A separate website, Discord Activity, Gateway connection, WebSocket transport, Hermes integration, AI opponents, automatic turn timer, payments, and rankings are outside this release. Vercel supports WebSockets, but this interaction-based design does not need them.

### Execution sequence

Follow `docs/features/discord-99/stages.md` and its three goal files when available:

- Stage 01: complete a local match through Discord-shaped interactions with correct public/private output and the signed HTTP entry point.
- Stage 02: connect durable PostgreSQL state, safe concurrency, Vercel continuation, and recoverable Discord delivery.
- Stage 03: finish bilingual interface polish and deployment documentation; obtain live Discord/Vercel evidence where access permits.

Continue through all ready stages within this goal. Make routine implementation decisions without repeatedly requesting confirmation. Update the roadmap and completion handoffs as evidence is obtained. If an external dependency blocks a live check, finish the unblocked code, documentation, and offline verification and identify the exact remaining setup action.

### Completion criteria

Demonstrate the applicable AT-01 through AT-40 scenarios from the specification. In particular:

- All card effects and 0/99 boundaries work, including two-player reverse and 5 resuming direction from its target.
- Exactly one physical card is played and one replacement is drawn per successful move.
- A no-legal-move player is eliminated; the final remaining player wins before any further legality test.
- Duplicate interactions and concurrent clicks cannot cause multiple state transitions.
- Other players cannot see or play a participant's hand.
- A new process restores the same match, and a failed board edit cannot repeat a committed move.
- The long-game board works after the creation interaction's token expires.
- The main flow is understandable and usable in both languages on desktop and mobile.

Run the repository's meaningful lint, type-check, test, and build gates. Use an isolated PostgreSQL database for real transaction/concurrency verification. Do not label an in-memory test as database evidence or a rendered fixture as a live Discord test.

Deliver a concise final handoff with implemented behavior, exact commands run and results, files changed, any deviations, and any unverified acceptance criteria. Do not claim a production deployment or live Discord test without observing it. Prepare deployment without purchasing services, creating paid resources, or publishing to production unless that action is already authorized in the implementation session. Keep secrets in server environment variables and never print them.

