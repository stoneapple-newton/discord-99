# Discord 99 — Product and implementation specification

Version: 1.0 draft  
Prepared: 28 December 2026, UTC+8  
Status: specification only; no application, account configuration, or deployment has been performed.

## 1. Goal and authority

Build a polished, private multiplayer version of the user's Chinese card game **99 / 九十九**, played directly in a Discord server. Friends create a lobby, join, see a shared table, view their own five-card hand privately, and play through buttons and menus. Host the interaction backend on Vercel and keep authoritative state in a managed PostgreSQL database.

The user's supplied rules are authoritative. Do not substitute rules from another game named 99, and do not import UNO rules. Section 2 separates those supplied requirements from proposed additions. The proposed defaults form a complete draft ruleset; when the user passes this document to Codex for implementation, use them as written unless the user amends them.

This is a greenfield proposal: no application repository, Discord application, Vercel project, database, credentials, or installed dependencies have been inspected. Code paths and commands below are proposed contracts, not claims about existing code. Respect the eventual repository's AGENTS.md and reuse compatible conventions.

### Intended first release

- Two to eight human players in a Discord guild text channel.
- A server-installed Discord application, slash commands, a shared message, and private interaction responses.
- Mobile-friendly native Discord controls, English and Traditional Chinese copy.
- Persistent games, correct rules, private hands, and safe handling of repeated or simultaneous clicks.
- A complete match, a winner, and an explicit rematch lobby.

The first release does not include a graphical Discord Activity, bots that play cards, gambling, payments, rankings, multiple lives, tournament rounds, automatic turn deadlines, or integration with the user's Hermes agent. These are potential later features, not prerequisites.

## 2. Rules: supplied requirements and proposed defaults

### 2.1 Requirements supplied by the user

| ID | Requirement |
| --- | --- |
| U-01 | Use a regular deck of playing cards. |
| U-02 | Each player begins with five cards. |
| U-03 | The shared running total begins at zero. |
| U-04 | A player plays one card on their turn. |
| U-05 | Number cards 1, 2, 3, 6, 7, 8, and 9 add their value to the running total. |
| U-06 | 4 reverses play order. |
| U-07 | 5 lets the player choose who plays next. |
| U-08 | 10 adds or subtracts 10. |
| U-09 | J is a pass. |
| U-10 | Q adds or subtracts 20. |
| U-11 | K makes the total 99. |
| U-12 | The total must not exceed 99. |
| U-13 | The game needs a good interface inside Discord. |
| U-14 | The backend is planned for Vercel. |

### 2.2 Proposed defaults that complete the ruleset

These choices were not explicitly supplied by the user. The first four are the most important gameplay decisions to review.

| ID | Proposed default | Consequence |
| --- | --- | --- |
| D-01 | Draw one replacement after every successful play, including special cards. | Every active player has five cards between turns. |
| D-02 | Valid totals are integers from 0 through 99 inclusive. | A subtraction below zero is illegal. |
| D-03 | A player who has no legal move when their turn arrives is eliminated. The total stays unchanged. The last active player wins. | This is one elimination match; it does not end at the first loser or reset the total after elimination. |
| D-04 | A 5 selects another active player, never the player using it. It changes only the next turn. | Seat order and current direction remain unchanged. |
| D-05 | One standard 52-card deck, no jokers; Ace represents 1; suits have no effect. | A is never 11 and no suit has a special power. |
| D-06 | Support 1–8 players. | Each physical card appears once; no extra decks are needed. |
| D-07 | Seats follow join order; start clockwise; choose the first player randomly in multiplayer. The human goes first in solo play. | Starting advantage is not reserved for the host. |
| D-08 | 4, 5, and J leave the total unchanged. | Playing a special card does not also add its printed rank. |
| D-09 | With two players, 4 still passes the turn to the opponent. | Reverse does not become a skip or an extra turn. |
| D-10 | There is no free pass. J must be played and replaced like every other card. | A player cannot skip voluntarily without a valid card effect. |
| D-11 | Confirmed departure during a match is a forfeit; closing Discord is not a departure. | Reopening Discord preserves the player's seat and hand. |
| D-12 | Turn timers are off in the first release. | No scheduler or unattended timeout is promised. An absent player can stall a match; the host or an authorized channel moderator can cancel it. |
| D-13 | One open lobby or active match per guild text channel. | Different channels may host independent games. |
| D-14 | A rematch creates a new lobby; the requester joins, and others explicitly join again. | Players are not silently enrolled in another match. |
| D-15 | The host or a channel moderator with Manage Channels may cancel through a private confirmation. | An absent host cannot permanently block the channel. Moderator cancellation grants no access to hands. |

If D-03 differs from the user's house rules, change the outcome model before implementing it. For example, ending a round on the first failure would be a different ruleset, not an implementation detail.

## 3. Exact card behavior

Let `T` be the shared total before a move. A completed move must result in `0 <= T <= 99`.

| Card | Total after play | Turn effect | Required choice |
| --- | --- | --- | --- |
| A | `T + 1` | Next active seat in current direction | None |
| 2, 3, 6, 7, 8, 9 | `T + rank` | Next active seat in current direction | None |
| 4 | `T` | Flip direction, then advance one active seat in the new direction | None |
| 5 | `T` | The selected active opponent goes next | Target player |
| 10 | `T + 10` or `T - 10` | Next active seat in current direction | Add or subtract |
| J | `T` | Next active seat in current direction | None |
| Q | `T + 20` or `T - 20` | Next active seat in current direction | Add or subtract |
| K | `99` | Next active seat in current direction | None |

K means **set to 99**, not add 99. It remains legal when the total is already 99. Reaching exactly 99 does not itself win or lose the game.

For 10 and Q, the player chooses the sign. Disable illegal options in the interface and validate the choice again on the server. Never silently change an invalid addition into a subtraction. Selecting the card without completing the sign or target choice does not play it.

At 99, ordinary cards are illegal. A 4, 5, J, K, 10 used as subtraction, or Q used as subtraction can still be played.

### Order examples

With clockwise seats Alice → Bob → Carol → David:

- Alice plays 4: direction becomes counterclockwise and David goes next.
- Alice plays 5 and selects Carol: Carol goes next. If Carol plays an ordinary card, David follows.
- Alice plays 5 and selects David: David goes next. If David plays an ordinary card, Alice follows.
- With only Alice and Bob active, either a 4 or a 5 played by Alice gives Bob the next turn.

Seat identities remain stable even when players are skipped or eliminated. A player eliminated on a selected turn is handled by the same elimination procedure as any other player.

## 4. Match lifecycle and turn resolution

### 4.1 Match states

| State | Allowed behavior | Exit |
| --- | --- | --- |
| `LOBBY` | Join, leave, read rules, host starts, authorized cancellation | `ACTIVE` or `CANCELLED` |
| `ACTIVE` | View own hand, play, confirm forfeit, refresh, read history, authorized cancellation | `FINISHED` or `CANCELLED` |
| `FINISHED` | Read result and history; request a new rematch lobby | Terminal for this game ID |
| `CANCELLED` | Read cancellation reason; create a new lobby | Terminal for this game ID |

Player states distinguish participating, eliminated, and forfeited players. Preserve original seat order for history. A lobby has participants but no dealt hands. No one may join an active match, and a player cannot rejoin after elimination or forfeit.

### 4.2 Creating and starting a lobby

1. `/99 create` creates a lobby in the current supported guild text channel and automatically joins its creator as host.
2. Reject a conflicting open game with a link to its board. Enforce the one-open-game rule in the database, including simultaneous creates.
3. Join is idempotent: clicking twice creates one seat. Reject bots and a ninth player.
4. Only the host may start. Require a usable public board. If the host starts alone, add one computer opponent. The human starts and the computer automatically chooses a random legal move on its turns.
5. On start, shuffle all 52 unique cards, deal five per player, set the total to zero, set direction clockwise, and choose the first player randomly in multiplayer. The human goes first in solo play.
6. Announce the current player on the public board. Players retrieve their hands through **My hand**; do not send unsolicited DMs.

Use standard runtime randomness for production shuffling and random starting-player selection. Allow deterministic injected randomness or an explicit deck in tests. Do not expose the seed or future deck order to players.

### 4.3 Atomic successful turn

Commit these changes together, once:

1. Validate the authenticated actor, guild and channel, game status, expected state revision, current turn, physical card ownership, and required sign or target.
2. Compute the full effect and reject a result outside 0–99.
3. Remove the played card from the hand and append it to the face-up played discard pile.
4. Apply the score and direction effects.
5. Draw one replacement into that player's private hand, reshuffling if necessary.
6. Select the next active player: the chosen target for 5; otherwise the next active seat in the resulting direction.
7. Resolve any consecutive no-legal-move eliminations and determine whether the match has a winner.
8. Persist state, the action result, and public history; advance the state revision; mark the public board as needing refresh.

An invalid action changes none of the gameplay state: no discard, draw, score change, direction change, turn advancement, or gameplay revision. Recording a rejected request for diagnostics or deduplication is allowed.

Do not hold a database transaction open while a player is choosing a sign or target. A selection screen is a preview; only the completed action is a mutation.

### 4.4 No legal move and winning

A legal move is a card in the current player's hand with at least one allowed completed effect. The engine decides this from the entire hand; players cannot claim failure to obtain a strategic free pass.

When the next player's hand has no legal move:

1. Mark that player eliminated and move their unplayed hand to the private returned-card pile.
2. Publish that they were eliminated because they had no legal move, without revealing their cards.
3. If exactly one active player remains, declare that player the winner immediately.
4. Otherwise advance from the eliminated seat in the current direction and repeat the legality check.

The total and direction do not change on elimination. There is no replacement draw. The last player wins even if their own hand would be unplayable: check for one remaining player before testing that player's hand. The cascade stops after at most the number of removable players.

A cascade may return to the player who just acted, particularly after a 5 targets a player near the end of the directional traversal. That actor has already drawn one replacement; evaluate the updated hand if their next turn arrives. They may be eliminated during the same committed action. Never reveal the now-surrendered hand in the success response.

### 4.5 Draw pile, played discard, and private returned cards

Keep these as distinct zones:

- Active players' hands, private to each owner.
- Draw pile, face down and server-only.
- Played discard pile, containing cards actually played face up.
- Private returned-card pile, also called muck, holding surrendered hands.

When a replacement is required and the draw pile is empty, retain the most recently played card as the top discard. Shuffle all older played discards together with the private returned cards to create a new draw pile. Clear the returned-card pile and draw the replacement. Do not announce the identities of returned cards.

Invariant: exactly 52 distinct physical cards exist once each across all zones. Every active player has five cards after a committed turn. A zero-card draw source under the supported player limit indicates an internal invariant failure: roll back the action, report a recoverable error, and do not invent cards.

### 4.6 Leaving, host transfer, and cancellation

- In a lobby, Leave removes the seat. The earliest remaining participant becomes host if needed; an empty lobby becomes cancelled.
- In an active match, Leave opens a private confirmation. Confirming forfeits the player's entire seat and moves their hand to private returned cards.
- If a non-current player forfeits, preserve the current turn unless only one active player remains.
- If the current player forfeits, advance in the current direction and use the normal elimination procedure.
- Transfer host authority to the earliest remaining active participant in original join order when the host leaves or is eliminated. If the match ends, the winner is the final host of that record.
- The host or a channel moderator with Manage Channels may cancel through a private confirmation. Recheck that authority when confirming. Cancellation ends the match without a winner and records who cancelled it. A moderator does not gain access to hands, card choices, or other host actions.
- An eliminated player may spectate but cannot play, restart the same match, or retrieve a former hand.
- Closing Discord does not forfeit a seat. Turn timers and host removal of other players are not part of this release.

## 5. Discord interface

### 5.1 Product direction

Use native Discord message components for the first release. Players stay in the channel; gameplay does not require an external website. A fully graphical card table would be a separate Discord Activity, which is an embedded web application using Discord's Embedded App SDK. [S1, S2]

Use **Components V2** consistently for both public panels and private hand panels: Container and Text Display for layout, and Action Rows with buttons or string selects for actions. Do not mix the V2 flag with traditional `content` or `embeds`. Keep each row to at most five buttons or one select, and remain within Discord's total component limit. [S3]

### 5.2 Public lobby

Show the title **99 · 九十九**, host, player count such as **4 / 8**, participants in seat order, selected language, and a compact rule summary. Buttons: **Join**, **Leave**, **Start**, **Rules**, **Cancel**.

Start and Cancel may appear to everyone because the board is shared; enforce host-only Start and host-or-moderator Cancel server-side and explain denials privately. Do not rely on hiding or disabling a shared button as authorization.

### 5.3 Public game board

Maintain one canonical bot-owned board message per game. Edit it as the game progresses. Do not post a new public message after every card or broadcast private hands.

| Region | Required content |
| --- | --- |
| Heading | Game title, short game ID, active/finished/cancelled status |
| Total | Prominent number, for example **87 / 99** |
| Turn | Current player, direction label with arrow, turn number |
| Seats | Stable seat list, active/eliminated/forfeited indicators, card counts only |
| Last play | Player, played card, chosen sign or target, and resulting total |
| Recent actions | Last three public events, newest first, with elimination reasons |
| Actions | My hand, Refresh table, Rules, History, Leave |
| Management actions | Host or moderator cancellation reachable through a private control panel or `/99 cancel` |

Use a restrained theme: green for totals 0–69, amber for 70–89, and red for 90–99. Always display numbers and text; color cannot be the only indicator. State explicitly that red is a warning, not automatic defeat.

Example content, not a literal Discord screenshot:

> **99 · 九十九**  
> **Total: 87 / 99**  
> **Your turn: Carol** · Clockwise ↻ · Turn 12  
> Alice · Bob · **Carol (current)** · David  
> Last play: Bob played 7♠: 80 → 87.

Fixtures and screenshots must use legal game states.

Do not promise that editing a mention will reliably generate a new mobile push notification. The board is the primary turn indicator; notification pings are not an acceptance requirement.

### 5.4 Private hand

**My hand** produces an ephemeral response visible only to the requester. It includes current total, current actor, a short rule hint, five distinct card controls, and a refresh action. [S4]

Use compact labels such as **A♠ +1**, **4♥ Reverse**, **5♣ Choose**, **10♦ ±10**, **Q♠ ±20**, **K♥ 99**. Use suit symbols plus text rather than red/black color alone. A 3+2 card layout is preferred for mobile; five in one row is acceptable only if the labels remain readable.

- Sort the displayed hand consistently by rank and then suit; identify actions by physical card ID, not current array position.
- On another player's turn, show the hand but disable all play controls and explain whose turn it is.
- On the current turn, disable a card if it has no legal completed effect.
- For ordinary cards, 4, J, and K, a card click commits the valid move directly.
- For 10 and Q, show explicit choices with resulting totals, such as **−10 → 77** and **+10 → 97**, plus Back. Disable an illegal sign.
- For 5, show a string select of active opponents in seat order. Selecting an eligible opponent completes the move. Use a game-specific list, not a server-wide user picker.
- Back cancels the selection without changing game state.
- After a successful play, refresh that player's private panel with the current board revision and their updated hand if they remain active. If the elimination cascade also eliminated them, show their elimination result without showing surrendered cards. If the match finished, show the result; no further play controls remain active.
- An expired or stale panel explains **The game has changed. Refresh your hand.** and offers a new view. Do not try to update every player's old ephemeral response after every turn.

If a 5 target leaves during selection, reject the stale submission and rebuild the eligible target list. Never select a different target automatically.

### 5.5 Commands and access

| Command | Purpose | Permission |
| --- | --- | --- |
| `/99 create [language]` | Create and join a lobby; language `en` or `zh-TW`, default `en` | Human user in supported channel |
| `/99 join` | Join the current lobby | Eligible human user |
| `/99 start` | Deal and begin | Host |
| `/99 hand` | Open own private hand | Active participant |
| `/99 table` | Show board link and request refresh; repair a deleted board | Channel user; recreation limited to participant or host |
| `/99 rules` | Read the complete rank rules and elimination rules | Channel user |
| `/99 history` | View a private paginated copy of public move history | Channel user |
| `/99 leave` | Leave lobby or confirm forfeit | Participant |
| `/99 cancel` | Confirm cancellation | Host or channel moderator with Manage Channels |
| `/99 rematch` | Create a fresh lobby after a finished/cancelled game | A previous participant |

Use buttons for the main flow; commands provide discovery and recovery. Public panels follow the lobby language. Private panels use the same language in v1; no per-player language preference system is required. English and Traditional Chinese copy should live in localization dictionaries rather than being scattered through handlers.

For unsupported DMs, group DMs, forum containers, or threads, respond with a short instruction to use a server text channel. Thread support can be added later with explicit permission handling.

## 6. Proposed technical architecture

### 6.1 Components

| Layer | Proposed choice | Responsibility |
| --- | --- | --- |
| User interface | Discord commands and Components V2 | Public board and ephemeral private hands |
| HTTP backend | TypeScript on Node.js Vercel Functions | Verify and handle Discord interactions |
| Rules engine | Pure TypeScript functions | Legal moves, turn transitions, elimination, card conservation |
| Persistence | Managed PostgreSQL, preferably Neon through Vercel Marketplace | Authoritative state, transactions, revisions, deduplication |
| Discord client | REST client and established interaction-verification library | Public message edits and private interaction responses |
| Verification | Vitest or repository equivalent; isolated PostgreSQL integration tests | Engine, authorization, concurrency, rendering, recovery |

A React or Next.js web frontend is not required for the native Discord UI. If the repository already uses Next.js, route handlers are an acceptable implementation. Choose compatible maintained package versions during implementation and commit the lockfile.

Discord supports HTTP interactions without a persistent Gateway connection. Vercel currently supports WebSockets, but this design does not require one: each command or click is an HTTP request. A future Activity could reuse the engine with a separate multiplayer transport. [S1, S5]

Use an external durable database. Never store the only copy of hands or games in process memory, a global Map, temporary files, or local SQLite on a function instance. Vercel Marketplace supports managed Postgres providers such as Neon and Supabase; prefer an existing suitable database if the user already has one. [S6]

### 6.2 Request lifecycle and persistence boundary

1. Read the untouched HTTP request body. Validate Discord's signature and timestamp headers with an established library before trusting or acting on the payload. Invalid signatures receive HTTP 401. Handle signed PING with PONG. [S7]
2. Parse and validate the interaction shape, application ID, guild/channel scope, and action type.
3. Acknowledge within Discord's three-second deadline. Prefer an immediate deferred ephemeral response for work involving the database or Discord REST. Acknowledgement means processing started, not that the move committed. Interaction tokens are valid for fifteen minutes. [S4]
4. Register the continuation with `waitUntil()` for a standalone Vercel Function, or `after()` in a compatible Next.js route. Do not leave an unregistered promise running after return. These mechanisms share the function timeout and do not provide durable retries. [S8]
5. Execute the authoritative action in a database transaction. Lock the game row or use a compare-and-swap update with its expected revision. Record a unique Discord interaction ID in the same atomic operation.
6. Commit the outcome before updating the public board. Send the player a private result and render the latest public projection.
7. If Discord rendering fails after commit, preserve the game and a persisted board-dirty marker. A later Refresh or interaction repairs the board from current state. Never apply the move again to repair a display failure.

If the continuation stops before commit, the move did not occur. If the outcome is uncertain, re-read persisted state and the interaction record before retrying. The UI must offer Refresh instead of claiming success prematurely.

This first release provides **request-driven recovery**. It does not promise that abandoned background work retries automatically, or that a board repairs itself while no one interacts. A durable queue/workflow would be an explicit future extension.

### 6.3 Public message ownership and synchronization

Create the canonical board as an ordinary bot-owned channel message. Store its guild, channel, and message IDs. Use bot-authenticated REST calls for long-lived public edits; do not depend on the original interaction token throughout a long match. [S9]

Coalesce concurrent refreshes with a short, recoverable, database-backed per-game publishing lease or equivalent. Render fresh state after acquiring the publishing right. Track the last rendered revision and the current dirty state; if the state advances during an edit, render again or leave the board dirty for the next request. Never let an old queued payload knowingly replace a newer committed view.

The database and a Discord message cannot update in one transaction. Temporary board lag is acceptable; incorrect authorization against a stale board is not. Every action checks current database state. Test reversed completion order and verify that a refresh converges to the newest revision.

If the board is deleted, an authorized participant can recreate it with `/99 table`. Persist the new canonical message ID. A component click from a superseded public board must route the user to the current board rather than mutate a different game. Missing permissions should produce a private actionable error and preserve the match.

### 6.4 Minimal data model

The following is a logical model; a JSONB state document plus indexed metadata is acceptable. Avoid unnecessary normalized card tables for a 52-card game.

| Record | Required fields |
| --- | --- |
| Game metadata | Game ID; schema/ruleset version; guild/channel IDs; canonical board message ID; phase; host ID; language; revision; created/updated timestamps |
| Game state, server-only | Total; direction; current actor; turn number; ordered seats; player statuses and hands; draw pile; played discard; private returned cards; winner or cancellation result |
| Processed interaction | Unique interaction ID; actor ID; game ID; action kind; outcome metadata; committed revision; processing timestamp |
| Public history | Ordered event ID; revision; actor; played card; chosen sign/target; old/new total; direction; elimination/forfeit/cancellation events |
| Board synchronization | Dirty flag; rendered revision; recoverable publisher lease metadata; last delivery error without credentials |

Store Discord snowflakes as strings, not JavaScript numbers. Index open games by guild/channel and enforce at most one lobby/active game per channel with a database constraint. State revision is independent of UI refreshes: reading or rendering a board does not invalidate a pending move unless game state actually changed.

Component routing may encode a game ID, action, card ID, expected revision, and short choice value, within Discord's limits. Treat all component data as untrusted. Derive the actor from the verified interaction; an ID supplied inside a component never grants permission.

### 6.5 Privacy, access, and operational behavior

- Only return the requesting player's current hand in an ephemeral response. Never expose hands, replacement draws, returned cards, or draw order through a public board, public history, health route, error, or log.
- Separate public and private state projections by explicit allowlists. Do not serialize the full game object into a message and remove fields afterward.
- Keep bot tokens and database credentials in server-only environment variables. A Discord public key is public verification configuration, but no secrets belong in component IDs, git, or client bundles.
- Suggested configuration: `DISCORD_APPLICATION_ID`, `DISCORD_PUBLIC_KEY`, `DISCORD_BOT_TOKEN`, `DATABASE_URL`, and optional `DISCORD_TEST_GUILD_ID`. A separate `TEST_DATABASE_URL` must target an isolated test database.
- Restrict registration and use to server contexts. Request only permissions actually used, such as View Channel, Send Messages, and Read Message History for recovery; do not request Administrator or message-content access for this design. Treat moderator permission as the invoking member's effective channel permission, not a privilege requested for the bot. [S10]
- Specify `allowed_mentions` on message creates and edits to prevent user-controlled names or history from producing unintended pings. Avoid mass mentions.
- Respect Discord rate limits and Retry-After responses. Bounded retries may run within the invocation budget; otherwise leave recoverable pending work. Refresh spam must not cause unlimited parallel REST edits.
- Check supported channel context and caller authorization on every action. An ordinary spectator may read the board and public history but cannot view a hand or change the match. A verified channel moderator may cancel, with confirmation, but gains no other gameplay or private-hand permission.
- Log action kind, request ID, game ID, revision, latency, and sanitized error category. Never log the raw interaction token or whole private state.
- Match the function region to the database region where practical. Record actual performance and deployment limitations instead of promising a free plan or a fixed cost.

## 7. Stable implementation requirements

| ID | Requirement | Primary delivery stage |
| --- | --- | --- |
| R-01 | Implement exactly the rank effects and the explicitly selected defaults. | 01 |
| R-02 | Deal, replace, reshuffle, and conserve all 52 distinct cards. | 01 |
| R-03 | Enforce turns, complete choices, direction, and legal totals atomically. | 01 and 02 |
| R-04 | Resolve elimination, forfeit, host transfer, winner, and cancellation. | 01 |
| R-05 | Provide lobby, channel isolation, joining, starting, and rematch behavior. | 01 and 02 |
| R-06 | Render a usable public board and private hand with appropriate card controls. | 01 and 03 |
| R-07 | Verify signed interactions, acknowledge promptly, and use correct response privacy. | 01 and 02 |
| R-08 | Persist authoritative state and survive process restarts or redeployments. | 02 |
| R-09 | Deduplicate actions and reject stale, unauthorized, or conflicting submissions. | 02 |
| R-10 | Protect all hidden-card data and server secrets. | 01 and 02 |
| R-11 | Recover public board rendering and missing-message failures. | 02 |
| R-12 | Supply English and Traditional Chinese copy and verify mobile usability. | 03 |
| R-13 | Supply automated evidence, installation/deployment instructions, and a candid handoff. | 01, 02, and 03 |

## 8. Acceptance scenarios

Use deterministic fixtures for rules and concurrency checks. Expected results below include replacement draws unless the row is an elimination, rejection, read, or cancellation. Synthetic fixtures must conserve the deck unless a test intentionally injects corrupt state.

| ID | Given / action | Expected result |
| --- | --- | --- |
| AT-01 | Start with 2, then 8 participants | Five unique cards per player, total 0, clockwise, valid random first actor; all 52 cards conserved. |
| AT-02 | Total 98; play A | Total 99 and correct next player. |
| AT-03 | Total 98; attempt 2 | Rejected; all gameplay state unchanged. |
| AT-04 | For each ordinary rank, test every total 0–99 | Legal exactly when addition is at most 99. |
| AT-05 | Total 5; choose 10− or Q− | Illegal; 10+ reaches 15 and Q+ reaches 25. |
| AT-06 | Total 90; choose 10+ or 10− | +10 rejected; −10 reaches 80. |
| AT-07 | Total 79 then 80; choose Q+ | 79 reaches 99; 80 is rejected. |
| AT-08 | Play K from total 0 and then from 99 | Both legal; result is 99. |
| AT-09 | Play J | Same total and direction; discard J, draw one, advance. |
| AT-10 | A/B/C/D clockwise; A plays 4 | Counterclockwise; D next. |
| AT-11 | Two active players; current player plays 4 | Opponent next, no extra turn. |
| AT-12 | A/B/C/D clockwise; A plays 5 choosing C; C plays 2 | C next, then D; original seating and clockwise direction remain. |
| AT-13 | Attempt 5 targeting self, spectator, eliminated player, or another game | Rejected without mutation. |
| AT-14 | Open Q or 5 selection, then Back | No cards, total, direction, or turn change. |
| AT-15 | Target forfeits or game revision advances before the choice completes | Stale choice rejected; refresh correct options. |
| AT-16 | Total 99; next hand contains only A, 2, 3, 6, 7 | Eliminate that player, privately return cards, no draw and no score reset. |
| AT-17 | Several consecutive players cannot play | Eliminate in direction order until playable actor or winner; no hidden cards disclosed. |
| AT-18 | Two remain; next player cannot play and the other also has no legal move | The other wins immediately; never eliminate the last player. |
| AT-19 | Replacement required with empty draw pile and nonempty older discard/muck | Shuffle eligible cards, retain latest played discard, draw one, conserve deck and privacy. |
| AT-20 | Each rank successfully plays | Exactly one replacement draw; actor ends with five cards if still active, or a cleared hand if subsequently eliminated. |
| AT-21 | Current vs non-current confirmed forfeit | Correct turn preservation/advance, host transfer, terminal precedence, and private returned cards. |
| AT-22 | Non-host tries Start; non-host without moderator permission tries Cancel; spectator tries Play/Hand | Private denial; no unauthorized state or hand disclosure. |
| AT-23 | Re-deliver an already processed interaction | Acknowledge its recorded outcome; no second play, deal, draw, or lobby. A private hand may be refreshed from current state. |
| AT-24 | Two distinct clicks race with the same expected revision | Exactly one commits; the other receives stale-state feedback. |
| AT-25 | Two simultaneous creates or ninth joins | Database constraint/capacity validation yields one open match and no over-capacity lobby. |
| AT-26 | Restart process or use a new function instance after a committed move | Same hands, total, piles, order, host, and turn restored from database. |
| AT-27 | Public board and every spectator response | No hand, replacement, muck identity, or deck order appears. |
| AT-28 | Invalid signature; valid signed PING | Invalid request gets 401 without action; valid PING gets PONG. |
| AT-29 | Slow database or REST call | Acknowledgement meets the three-second deadline; continuation uses the supported lifecycle and reports its outcome truthfully. |
| AT-30 | Board edit fails after game commit | Match advances once; Refresh repairs the board from persisted state. |
| AT-31 | Board edit completion order races; game advances during rendering | No stale action is accepted; refresh converges to current revision and dirty state is tracked correctly. |
| AT-32 | Original game-creation interaction is older than 15 minutes | New interactions work and public board edits use bot authentication. |
| AT-33 | Delete public board, then authorized `/99 table` | Recreate and persist one canonical board; stale old controls do not affect another game. |
| AT-34 | Finished/cancelled match receives a play | Rejected; rematch creates a fresh lobby with explicit joining. |
| AT-35 | English and Traditional Chinese, desktop and mobile | Complete create/join/hand/play/sign/target/leave/rules flow without clipped essential labels or hidden required controls. |
| AT-36 | Rule and state property checks over seeded action sequences | Total remains 0–99, cards conserved, current actor valid, active hands size five, terminal winner unique. |
| AT-37 | An old private hand is reopened; an eliminated user requests a hand | Active owner receives only their fresh hand; eliminated user receives no surrendered cards. |
| AT-38 | Duplicate join, host lobby departure, empty lobby, rematch conflict | Single seat, correct host transfer, empty lobby cancellation, no second open game. |
| AT-39 | A/B/C/D clockwise at 99; A plays 5 choosing D; D has no legal move; A's replacement leaves A with only ordinary cards; B has a legal move | D then A are eliminated in that order; B is current; A drew exactly once and receives an elimination message without surrendered cards. |
| AT-40 | Host absent; moderator with Manage Channels confirms Cancel; ordinary spectator attempts the same | Moderator cancels with no winner or hand access; ordinary spectator is denied. |

Mocked tests are valid evidence for engine and rendering behavior. They are not evidence of real Discord delivery, PostgreSQL race correctness, Vercel continuation behavior, or mobile layout. Label each verification environment explicitly.

## 9. Delivery and release evidence

Provide a working repository with:

- A pure rules engine and focused tests for the acceptance scenarios.
- Verified interaction endpoint, command registration script, Discord renderers, and persistence adapter.
- Versioned database migrations and an isolated test database workflow.
- `.env.example` with placeholders only; lockfile; reproducible scripts for lint, type checking, tests, build, and command registration.
- A README covering local setup, Discord application creation, guild install, required permissions, interactions URL, PostgreSQL connection, Vercel deployment, and troubleshooting.
- Screenshots or recorded manual observations from the actual Discord UI when accessible. Clearly distinguish fixtures or mockups from live evidence.
- A handoff listing delivered behavior, changed files, tests actually run, incomplete criteria, and remaining external setup steps.

Proposed repository paths: `api/interactions.ts`, `src/game/`, `src/discord/`, `src/storage/`, `src/i18n/`, `scripts/register-discord-commands.ts`, `tests/`, and `docs/features/discord-99/`. Adapt compatible existing conventions rather than rewriting an unrelated application.

Suggested package-script contract, to be implemented before claiming these commands exist: `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:integration`, and `npm run build`. Integration tests must refuse to target the ordinary production database by accident.

Live release evidence should include a complete game with at least three human test accounts, every special-card UI, hidden-hand checks from two accounts, a two-player reverse check, a refresh after restart, and a long-game board edit. Do not implement a production debug command that reveals or changes cards merely to create test scenarios; use isolated fixtures or a development-only harness that cannot run in production.

When credentials or account access are missing, finish all available implementation and offline verification, prepare exact setup steps, and identify the blocked live checks. Do not claim a deployed or tested live game without observing it. Planning and code preparation alone do not authorize purchases, paid resource provisioning, public promotion, or production deployment.

## 10. Staged Codex delivery

The downloadable handoff bundle places this document at `docs/features/discord-99/feature.md` and includes a roadmap plus three standalone goal files.

| Stage | Observable outcome | Dependency |
| --- | --- | --- |
| 01 | Complete a local match through Discord-shaped interactions with correct rules, public/private renderers, and a signed HTTP entry point. | This specification; repository preflight |
| 02 | Run the same match with durable PostgreSQL state, safe concurrent actions, Vercel continuation, and recoverable Discord delivery. | Stage 01 |
| 03 | Deliver polished bilingual Discord screens and deployment/setup documentation, with live evidence where access permits. | Stage 02 |

Temporary in-memory stores may exist only as explicit test doubles. Stage 01 does not constitute a production release; Stage 02 must replace every production use of ephemeral state. None of the stages is complete merely because its code compiles.

## 11. Official technical sources

Checked 28 December 2026. These sources support platform behavior, not the house rules or proposed product decisions.

- **S1:** [Discord HTTP interactions and commands](https://docs.discord.com/developers/platform/interactions)
- **S2:** [Discord Activities](https://docs.discord.com/developers/activities/overview)
- **S3:** [Discord components, V2 and limits](https://docs.discord.com/developers/components/reference)
- **S4:** [Interaction responses, deadlines and ephemeral responses](https://docs.discord.com/developers/interactions/receiving-and-responding)
- **S5:** [Vercel WebSockets and shared-state requirements](https://vercel.com/docs/functions/websockets)
- **S6:** [Managed databases through Vercel Marketplace](https://vercel.com/docs/marketplace-storage)
- **S7:** [Discord interaction endpoint verification](https://docs.discord.com/developers/interactions/overview)
- **S8:** [Vercel continuation APIs and limitations](https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package)
- **S9:** [Discord bot-owned message creation and editing](https://docs.discord.com/developers/resources/message)
- **S10:** [Discord permissions](https://docs.discord.com/developers/topics/permissions)

