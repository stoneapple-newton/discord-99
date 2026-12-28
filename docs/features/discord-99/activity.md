# 99 / 九十九 · Discord Activity

## Goal

Play an entire game at a graphical table inside Discord. This extends the initial release in feature.md and supersedes its Activity exclusion. Keep the message interface working for existing installations and players who switch surfaces mid-match.

## Player journey

1. Create with /99 create. When configured, the bot board offers **Open Game** to launch the Activity in the current guild channel. If no table exists, explain how to create one. Opening or closing the UI never changes a seat.
2. Show the lobby, host and joined seats. Offer Join, host Start for 2–8 players or Play vs CPU for a solo host. Spectators can watch public play.
3. Render a responsive felt table with opponents and card backs, active turn, direction, total, last discard and the viewer's private hand. Distinguish suits and unavailable cards without relying on color alone. Show readable seat identities and elimination status.
4. Select a legal card, preview the resulting total and confirm or go back. For 10 and Q show legal signs. For 5 choose another active seat. Follow all existing rules including automatic draw and CPU response. Prevent accidental duplicate submissions.
5. Update automatically across clients and bot moves. Recover after reconnect and stale actions. Show rules, public move history, confirmed leave/forfeit, winner and rematch. Preserve the table's English or Traditional Chinese setting. Support keyboard and touch at phone and desktop widths.

## Implementation boundaries

- Use the Discord Embedded App SDK and Vercel-hosted assets/API. Keep launch opt-in. Document portal settings, URL mapping, environment, build, deployment and rollback. No new always-on server required. Polling is acceptable.
- Authenticate through Discord using server-verified signed proxy headers or server-side credential exchange. Verify identity and access to the specific guild/channel or Activity instance server-side. Never trust browser-supplied actor or privileges. Fail closed on expired or invalid access. Keep secrets out of bundles, URLs and logs.
- Use the same PostgreSQL match and TypeScript rules as the bot. Serialize mutations, validate revision and match identity, enforce permissions and handle retries safely. Keep the bot board updated. Return only public information plus the authenticated viewer's own hand and allowed options. Never ship raw game state. Disable private response caching.

## Acceptance checks

- Exercise launch enabled/disabled, invalid credentials, cross-channel denial, spectator and two-player privacy, illegal and stale moves, concurrent/repeated submissions and shared bot/Activity state.
- Verify CPU play, sign and target selection, winner/rematch and refresh. Check both languages, narrow and wide layouts, keyboard focus, loading and recovery. Provide a reproducible local UI preview with synthetic data isolated from production authentication.
- Run lint, typecheck, tests, local PostgreSQL integration and production build. Document evidence and any live checks still requiring Discord configuration. Review changes, resolve findings and rerun affected checks before committing.
