# Discord 99 — Delivery roadmap

Prepared 28 December 2026. See the handoffs and evidence.md for observed results.

Authoritative specification: [feature.md](feature.md). User-supplied requirements and proposed house-rule defaults are identified separately there.

## Roadmap

| Stage | Observable outcome | Dependencies | Requirements | Status | Goal |
| --- | --- | --- | --- | --- | --- |
| 01 | A complete local match runs through Discord-shaped interactions with correct public/private output. | Repository preflight and feature specification | R-01–R-07, R-10, R-13 | Local checks passed | [goal_stage_01.md](goal_stage_01.md) |
| 02 | The game runs with durable PostgreSQL state, safe concurrent actions, and recoverable Discord delivery on the Vercel execution model. | Stage 01 contracts and checks | R-03, R-05, R-07–R-11, R-13 | PostgreSQL passed, live checks pending | [goal_stage_02.md](goal_stage_02.md) |
| 03 | Friends receive polished bilingual screens, installation instructions, and a verified release candidate. | Stage 02 durable playable integration | R-06, R-12, R-13; final integration of all requirements | Candidate prepared, live checks pending | [goal_stage_03.md](goal_stage_03.md) |

## Rules for progress

- Read current code and applicable AGENTS.md before setting a stage in progress.
- A local simulation is useful evidence, but production must never fall back to an in-memory game store.
- Use the AT acceptance scenarios as the shared behavior contract. Record actual commands and observed results in each stage handoff.
- A later stage may begin on available prerequisites while an external check is blocked; keep that blocked check visible. Do not mark a stage complete when its required evidence is missing.
- No existing repository, package versions, Discord application, Vercel project, or database has been verified during planning. Resolve routine implementation choices against the actual environment.
- Missing deployment authorization or credentials do not prevent preparing code, migrations, and setup steps. They do prevent claiming a live release.

## Verification commands

The [latest local run](evidence.md#latest-local-verification) passed 18 game, HTTP and delivery tests and two isolated PostgreSQL tests. Hosted and client checks remain open.

- `npm run lint`
- `npm run typecheck`
- `npm test`
- `npm run test:integration`
- `npm run build`

Use `npm run test:local` for a disposable server. Integration tests use an isolated `TEST_DATABASE_URL`, not an ordinary production connection.
