# 99 · 九十九

A private game for 1–8 players in one Discord guild text channel. One bot message shows the table. Only you see your ephemeral hand. The table language is English or Traditional Chinese. The [specification](docs/features/discord-99/feature.md) defines the rules. See [verification and remaining live checks](docs/features/discord-99/evidence.md) before release.

## Play

1. Run `/99 create` or `/99 create language:zh-TW`. You join as host. Press **Play vs CPU** to go first against a computer that picks a random legal move each turn. For multiplayer, let friends press **Join** first, then press **Start**.
2. Press **My hand**. Wait for your seat to be current and refresh your hand. Pick a card, then choose a sign or an opponent by seat number if prompted. **Back** changes nothing.
3. Read the board for the next turn. Edits may not generate push notifications. **History** shows public events with paging. Open History on a previous result board to review that match after a rematch. **Leave** during play asks you to confirm a forfeit.
4. The sole survivor wins. **Rematch** opens a new lobby with only the requester seated. Everyone else joins again.

**Rules.** One standard deck, no jokers. Join order sets seats. Start clockwise at zero with a random player in multiplayer and five cards per player. A adds 1. The 2, 3, 6, 7, 8 and 9 add face value. A 4 reverses and advances, even with two players. A 5 chooses the next player. J passes. These three keep the total. Choose ±10 for 10 and ±20 for Q. K sets 99 even at 99.

**House defaults.** Play exactly one and draw one after every successful play. Stay in 0–99 inclusive. A 5 can select only another active player, once, without changing direction. A player unable to move is eliminated without resetting the total. Keep checking in order until someone can play or one player remains. The survivor wins immediately. When the draw pile empties, keep the newest discard and shuffle older discards with privately returned hands.

Closing Discord keeps your seat. There is no timer. The earliest remaining participant takes over when the host leaves or is eliminated. The host or a member with effective Manage Channels can confirm `/99 cancel` privately. One open lobby or match is allowed per channel. The slash commands are `create`, `join`, `start`, `hand`, `table`, `rules`, `history`, `leave`, `cancel` and `rematch`, all under `/99`.

## Local verification

Use Node 24 and npm in the project root. The local database helper was exercised as an unprivileged user in Linux on WSL.

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run test:local
npm run build
npm run register -- --dry-run
```

`npm test` includes signed, simulated Discord matches. `test:local` starts an isolated PostgreSQL server on loopback, generates a temporary password and runs `npm run test:integration` with its own TEST_DATABASE_URL. No Docker or application credentials are needed. To test a separate server, unset DATABASE_URL and supply TEST_DATABASE_URL for a dedicated database whose name ends in `_test`. Only sslmode and channel_binding query parameters are accepted. Run `npm run test:integration`. It creates tables and leaves synthetic rows in that database. Never use a production database for fixtures.

## Install in a test guild

1. In the [Discord Developer Portal](https://discord.com/developers/applications) create an application. Copy General Information → Application ID and Public Key. From Bot, generate a token and store it privately. Keep privileged intents off. Enable Guild Install only and restrict installation to your intended server.
2. Configure Guild Install with `applications.commands` and `bot`. Grant View Channel, Send Messages and Read Message History. Use the install link to add it to the test guild. Check channel overrides and give players Use Application Commands. Enable Developer Mode in Discord and copy the server ID. The bot needs neither Administrator nor Manage Channels.
3. Choose a durable PostgreSQL database. Use the provider's TLS connection URL with certificate verification, preferably a pooler supporting transactions. Create an empty application database or dedicated schema. Run the migration command below as the schema owner. It applies 001 and 002 idempotently. Existing installations also need 002 before deploying this version so Start can persist Discord rate-limit cooldowns. The runtime needs schema usage, sequence usage, SELECT, INSERT and UPDATE on the app tables. Restrict database and backup access because state contains hands.
4. Put local configuration in a private, ignored `.env` using the names below. Use a secret manager for hosted variables. Do not paste credentials into commands, chat, logs or git. The following Bash commands use Node's environment file loader. Supplying the same names directly through the environment also works.

| Variable | Where used |
| --- | --- |
| DISCORD_APPLICATION_ID | Function and registration |
| DISCORD_PUBLIC_KEY | Function, 64 hexadecimal characters |
| DISCORD_BOT_TOKEN | Function and registration |
| DATABASE_URL | Migration and function, PostgreSQL URL |
| DISCORD_TEST_GUILD_ID | Local registration only |
| TEST_DATABASE_URL | Dedicated integration runner only |

```sh
# Only if you have no .env yet
(umask 077 && cp -n .env.example .env)
# Fill the private file before running the next command
node --env-file=.env --import tsx scripts/migrate.ts
```

5. In Vercel import this repository at its root as **Other**, Node 24.x, install with `npm ci`, build with `npm run build`. The empty public directory keeps static output separate. The function is [api/interactions.ts](api/interactions.ts). Pick a region near PostgreSQL. Set the first four variables in the chosen environment. Use a separate test Discord application and database for preview work. Do not deploy test connection strings or use a browser-exposed variable prefix.
6. When authorized, deploy and set the Discord Interactions Endpoint URL to `https://<your-host>/api/interactions`. It must accept public HTTPS POST without a login page, redirects or body transformations. Save it and verify Discord accepts the signed PING. Only use a deployment intended to receive public interactions.
7. Register the command in the selected test guild with the command below. It upserts only /99. With variables exported, `npm run migrate` and `npm run register` are equivalent to the respective Node invocations.

```sh
node --env-file=.env --import tsx scripts/register.ts
```

Run the [live checklist](docs/features/discord-99/evidence.md#live-checklist) in that server. No Gateway process, web client, scheduler or DM permissions are needed.

## Recovery and operation

- **Stale controls** — open the linked current board for lobby actions. If the board is missing, a participant can run `/99 table`. For a stale hand, use `/99 hand` for your latest cards. If a choice expired, select again. A spectator cannot inspect a hand.
- **Board missing or delayed** — run `/99 table`. A participant can recreate a deleted message. Restore the three channel permissions first if access was denied. After a rate limit wait for the indicated Discord cooldown. An abandoned publishing lease expires after 30 seconds. Then request another refresh.
- **Uncertain response** — check `/99 table`, history and your hand before trying again. An acknowledgement only starts processing. A move and its interaction receipt commit together. A Discord failure cannot undo the move. Repair is request-driven and needs a later interaction.
- **Endpoint rejected** — check the public key, application ID, access protection, endpoint path and raw signature headers. Missing configuration returns 503. If storage is unreachable, check TLS, database permissions and migrations 001 and 002. There is no production memory fallback.
- **Operations** — keep request bodies, webhook URLs containing interaction tokens, database bind values and private responses out of tracing. Application logs contain action, interaction and game IDs, revision, category and duration. Restrict log access. The server stores a versioned JSONB game with ordered public events, processed IDs and publishing metadata. Plan backup and retention according to your server's needs.

See the [Discord interaction reference](https://docs.discord.com/developers/interactions/receiving-and-responding) and [Vercel Node runtime guide](https://vercel.com/docs/functions/runtimes/node-js) for platform details.
