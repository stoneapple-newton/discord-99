import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, randomInt, randomUUID, sign } from "node:crypto";
import { test } from "node:test";
import { applyMigrations } from "../scripts/migrations.js";
import { activity } from "../src/activity.js";
import { Discord, processAction } from "../src/delivery.js";
import type { Transport } from "../src/flow.js";
import { type Action, type Game, legal, rank } from "../src/game.js";
import { DeliveryError, database, Postgres } from "../src/storage.js";

const url = process.env.TEST_DATABASE_URL;
function safe(raw: string) {
	try {
		const u = new URL(raw);
		return (
			/^postgres(ql)?:$/.test(u.protocol) &&
			/^\/[a-z0-9_]+_test$/.test(u.pathname) &&
			[...u.searchParams.keys()].every(
				(k) => k === "sslmode" || k === "channel_binding",
			)
		);
	} catch {
		return false;
	}
}
if (!url || process.env.DATABASE_URL || !safe(url))
	throw Error(
		"Unset DATABASE_URL and use an isolated TEST_DATABASE_URL ending in _test",
	);
let serial = Date.now() * 1000 + randomInt(500);
const id = () => String(++serial);
const guild = id(),
	channel = id();
const action = (
	op: string,
	user = "1",
	extra: Partial<Action> = {},
): Action => ({ guild, channel, id: id(), op, user, ...extra });
test("PostgreSQL transactions, competing publishers and recovery", async (t) => {
	const pool = database(url),
		other = database(url);
	t.after(async () => {
		await pool.end();
		await other.end();
	});
	const db = new Postgres(pool, () => 0),
		second = new Postgres(other, () => 0);
	await applyMigrations(pool);
	console.log(
		"PostgreSQL",
		(await pool.query("SHOW server_version")).rows[0].server_version,
	);
	const load = async () =>
		(await pool.query("SELECT * FROM games WHERE channel=$1", [channel]))
			.rows[0];
	// A lost POST response can return the earlier message when its nonce is retried.
	const extra = id();
	const open = action("create", "1", { channel: extra });
	const first = (await db.apply(open)).game as Game;
	let newer = first;
	let patched = 0;
	await db.publish(first, open, {
		async exists() {
			return true;
		},
		async board(snapshot) {
			if (snapshot.board) patched = snapshot.rev;
			else
				newer = (await second.apply(action("join", "2", { channel: extra })))
					.game as Game;
			return "456";
		},
		async reply() {},
	});
	assert.equal(patched, newer.rev);
	assert.equal((await db.current(first)).board, "456");
	await t.test(
		"private Activity codes are channel-bound, single-use and expire",
		async () => {
			const code = await db.gameCode(open);
			const api = (body: object, token = "") =>
				activity(
					new Request("https://example.org/api/activity", {
						method: "POST",
						headers: {
							"Content-Type": "application/json",
							"X-Game-Session": token,
						},
						body: JSON.stringify(body),
					}),
					"99",
					"",
					db,
					new Discord("99", "", ""),
				);
			const pair = { op: "pair", code, channel: extra };
			assert.equal((await api({ ...pair, channel })).status, 401);
			const attempts = await Promise.all([api(pair), api(pair)]);
			assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 401]);
			const success = attempts.find((r) => r.ok);
			assert.ok(success);
			const { session } = await success.json();
			const read = { op: "read" };
			const view = (await (await api(read, session)).json()).table;
			assert.equal(view.user, open.user);
			assert.equal(view.id, first.id);
			const nextCode = await db.gameCode(open);
			await pool.query(
				"UPDATE activity_access SET code_until=now(),session_until=now() WHERE channel=$1",
				[extra],
			);
			assert.equal((await api(read, session)).status, 401);
			assert.equal((await api({ ...pair, code: nextCode })).status, 401);
		},
	);
	const rules = action("rules");
	assert.equal((await db.apply(rules)).view, "rules");
	assert.equal((await second.apply(rules)).view, "rules");
	const create = action("create");
	const creates = await Promise.all([
		db.apply(create),
		second.apply(action("create")),
	]);
	assert.deepEqual(creates.map((o) => o.view).sort(), ["conflict", "ok"]);
	assert.ok((await second.apply(create)).duplicate);
	const g = creates[0].game as Game;
	let posted = 0;
	const rest: Transport = {
		async exists() {
			return true;
		},
		async board(game) {
			return game.board ?? String(++posted);
		},
		async reply() {},
	};
	await t.test(
		"Activity and bot share a match and serialize retries",
		async () => {
			const channel = id();
			const create = action("create", "1", { channel });
			const lobby = (await db.apply(create)).game as Game;
			const transport = {
				...rest,
				async board() {
					return "99";
				},
			};
			await db.publish(lobby, create, transport);
			const pair = generateKeyPairSync("ed25519");
			const key = pair.publicKey
				.export({ format: "der", type: "spki" })
				.toString("hex")
				.slice(-64);
			const now = Math.floor(Date.now() / 1000);
			const payload = Buffer.from(
				JSON.stringify({
					application_id: "90",
					guild_id: guild,
					channel_id: channel,
					user_id: "1",
					created_at: now,
					expires_at: now + 60,
				}),
			);
			const headers = {
				"content-type": "application/json",
				"x-discord-proxy-payload": payload.toString("base64"),
				"x-signature-ed25519": sign(null, payload, pair.privateKey).toString(
					"base64",
				),
				"x-signature-timestamp": String(now),
			};
			async function run(body: object) {
				const res = await activity(
					new Request("https://example.org", {
						method: "POST",
						headers,
						body: JSON.stringify(body),
					}),
					"90",
					key,
					second,
					transport,
				);
				assert.equal(res.status, 200);
				return (await res.json()).table;
			}
			const start = {
				op: "start",
				game: lobby.id,
				rev: lobby.rev,
				request: randomUUID(),
			};
			await Promise.all([run(start), run(start)]);
			const started = await db.current(lobby);
			assert.equal(started.rev, lobby.rev + 1);
			assert.equal(started.phase, "ACTIVE");
			const card = started.seats[0].hand[0];
			const move = {
				op: "play",
				game: lobby.id,
				rev: started.rev,
				request: randomUUID(),
				card,
				choice: legal(started, card)[0].choice,
			};
			await Promise.all([
				run(move),
				run(move),
				db.apply(action("play", "1", { ...move, channel })),
			]);
			const played = await db.current(lobby);
			assert.equal(
				played.events.filter((e) => e.actor === "1" && e.kind === "play")
					.length,
				1,
			);
			const view = await run({ op: "read" });
			assert.equal(view.rev, played.rev);
			assert.equal(view.id, lobby.id);
			assert.equal(await db.latest(guild, id()), undefined);
		},
	);
	// A spectator cannot acquire the publishing lease on a boardless game.
	assert.equal(await db.publish(g, action("rules", "99"), rest), "pending");
	assert.equal((await load()).last_error, null);
	const edits: number[] = [];
	await db.publish(g, action("table"), {
		...rest,
		async board(game) {
			if (game.board) edits.push(game.rev);
			return rest.board(game);
		},
	});
	assert.deepEqual(edits, [g.rev]);
	assert.equal(posted, 1);
	const joins = await Promise.all(
		Array.from({ length: 8 }, (_, i) =>
			(i % 2 ? db : second).apply(action("join", String(i + 2))),
		),
	);
	assert.equal(joins.filter((j) => j.view === "ok").length, 7);
	assert.equal((await load()).state.seats.length, 8);
	// A failed receipt insert must roll back the preceding state write.
	const bad = action("start");
	Object.assign(bad, { id: null });
	await assert.rejects(db.apply(bad, rest));
	assert.equal((await load()).state.phase, "LOBBY");
	assert.equal(
		(
			await db.apply(action("start"), {
				...rest,
				async exists() {
					return false;
				},
			})
		).view,
		"repair",
	);
	let probes = 0;
	const rate = {
		...rest,
		async exists() {
			probes++;
			throw new DeliveryError("rate", 30);
		},
	};
	for (const store of [db, second])
		assert.equal((await store.apply(action("start"), rate)).view, "retryStart");
	assert.equal(probes, 1);
	await pool.query("UPDATE games SET probe_after=NULL WHERE id=$1", [g.id]);
	const start = action("start");
	const started = await Promise.all([
		db.apply(start, rest),
		second.apply(start, rest),
	]);
	assert.equal(started.filter((o) => o.duplicate).length, 1);
	const game = started[0].game as Game;
	const card = game.seats.find((s) => s.id === game.current)?.hand[0] as string;
	const move = action("play", game.current, {
		rev: game.rev,
		card,
		choice: legal(game, card)[0].choice,
	});
	const moves = [move, { ...move, id: id() }];
	const results = await Promise.all([
		db.apply(moves[0]),
		second.apply(moves[1]),
	]);
	assert.deepEqual(results.map((o) => o.view).sort(), ["played", "stale"]);
	const winner = results.findIndex((o) => o.view === "played");
	const after = results[winner].game as Game;
	assert.equal(after.draw.length, game.draw.length - 1);
	assert.ok((await db.apply(moves[winner])).duplicate);
	// Compare in a fresh Node process. The fixture travels over stdin, never argv.
	const child = spawnSync(
		process.execPath,
		[
			"--import",
			"tsx",
			"--input-type=module",
			"-e",
			`
 import {Postgres,database} from "./src/storage.ts"
 import {isDeepStrictEqual} from "node:util"
 import {readFileSync} from "node:fs"
 const {request,expected}=JSON.parse(readFileSync(0,"utf8"))
 const pool=database(process.env.TEST_DATABASE_URL)
 try{
 const result=await new Postgres(pool).apply(request)
 if(!isDeepStrictEqual(result.game,expected))process.exitCode=2
 }finally{await pool.end()}
`,
		],
		{
			input: JSON.stringify({
				request: action("hand", after.current),
				expected: after,
			}),
			timeout: 15000,
		},
	);
	assert.equal(child.status, 0, "restart must restore all fields");
	for (const category of ["permissions", "network", "rate"] as const) {
		const fault = {
			...rest,
			async board() {
				throw new DeliveryError(category);
			},
		};
		await db.publish(after, move, fault);
		const row = await load();
		assert.equal(row.last_error, category);
		assert.equal(row.dirty, true);
		assert.equal(row.revision, after.rev);
	}
	const table = action("table");
	await db.publish(after, table, rest);
	assert.equal((await load()).dirty, false);
	const ready = Promise.withResolvers<void>(),
		release = Promise.withResolvers<void>();
	let privatePanel = "";
	const overlappingEdits: number[] = [];
	await pool.query("UPDATE games SET dirty=true WHERE id=$1", [g.id]);
	const delayed = processAction(action("hand", after.current), db, {
		...rest,
		async reply(panel) {
			privatePanel = JSON.stringify(panel);
		},
		async board(snapshot) {
			overlappingEdits.push(snapshot.rev);
			ready.resolve();
			await release.promise;
			return "1";
		},
	});
	await ready.promise;
	const next = (
		await second.apply(action("forfeit", after.current, { rev: after.rev }))
	).game as Game;
	assert.equal(await second.publish(next, table, rest), "pending");
	release.resolve();
	await delayed;
	assert.match(privatePanel, /Forfeited/);
	assert.ok(!privatePanel.includes(":pick:"));
	for (const card of next.muck) assert.ok(!privatePanel.includes(card));
	assert.deepEqual(overlappingEdits, [after.rev, next.rev]);
	assert.equal((await load()).dirty, false);
	assert.equal((await load()).rendered, next.rev);
	const deleted = {
		...rest,
		async board(x: Game) {
			if (x.board === "1") throw new DeliveryError("missing");
			return rest.board(x);
		},
	};
	assert.equal(
		await db.publish(next, action("table", "99"), deleted),
		"repair",
	);
	assert.equal(posted, 1);
	await Promise.all([
		db.publish(next, table, deleted),
		second.publish(next, table, deleted),
	]);
	assert.equal(posted, 2);
	assert.equal((await load()).board, "2");
	assert.equal(
		(await db.apply(action("leave", "1", { game: g.id, message: "1" }))).view,
		"conflict",
	);
	// Simulate a suspended invocation losing its lease and completing last.
	const stalled = Promise.withResolvers<void>(),
		resume = Promise.withResolvers<void>();
	const late = db.publish(next, table, {
		...rest,
		async board() {
			stalled.resolve();
			await resume.promise;
			return "2";
		},
	});
	await stalled.promise;
	await pool.query(
		"UPDATE games SET until_at=now()-interval '1 minute' WHERE id=$1",
		[g.id],
	);
	const newest = (
		await second.apply(action("forfeit", next.current, { rev: next.rev }))
	).game as Game;
	await second.publish(newest, table, rest);
	resume.resolve();
	await late;
	assert.equal((await load()).dirty, true);
	await db.publish(newest, table, rest);
	assert.equal((await load()).dirty, false);
	assert.equal((await load()).rendered, newest.rev);
	const fail = new Discord(
		"1",
		"fixture",
		"fixture",
		async () => new Response(null, { status: 403 }),
	);
	assert.equal(await db.publish(newest, table, fail), "repair");
	const cancel = action("cancelled", newest.host, { rev: newest.rev });
	const confirmations = await Promise.all([
		db.apply(cancel),
		second.apply({ ...cancel, id: id() }),
	]);
	assert.deepEqual(confirmations.map((o) => o.view).sort(), ["ok", "stale"]);
	const terminal = confirmations[0].game as Game;
	assert.equal(terminal.phase, "CANCELLED");
	const rematch = await db.apply(action("rematch", newest.host));
	assert.equal(rematch.game?.phase, "LOBBY");
	const archived = await db.apply(
		action("history", "99", { game: g.id, message: "2", rev: terminal.rev }),
	);
	assert.equal(archived.game?.id, g.id);
	assert.equal(archived.view, "history");
	assert.equal(
		(await db.apply(action("history", "99", { game: g.id, choice: "1" }))).game
			?.id,
		g.id,
	);
	const replay = await db.apply(moves[winner]);
	assert.equal(replay.view, "played");
	assert.equal(replay.receipt?.revision, after.rev);
	assert.equal(replay.game, undefined);
	assert.equal((await db.apply(action("table"))).game?.id, rematch.game?.id);
	// A participant in both games clicks an obsolete control before the new POST.
	let conflict = "";
	await processAction(
		action("table", newest.host, { game: g.id, message: "2", rev: newest.rev }),
		db,
		{
			...rest,
			async reply(panel) {
				conflict = JSON.stringify(panel);
			},
		},
	);
	assert.match(conflict, /game changed/);
	assert.match(conflict, /99 table/);
	assert.equal(posted, 2);
	assert.ok(rematch.game);
	assert.equal((await db.current(rematch.game)).board, undefined);
});

test("a three-player match survives switching PostgreSQL pools every turn", async (t) => {
	const stores = [
		new Postgres(database(url), () => 0),
		new Postgres(database(url), () => 0),
	];
	t.after(async () => {
		for (const store of stores) await store.pool.end();
	});
	await applyMigrations(stores[0].pool);
	const room = id();
	const command = (op: string, user: string, extra: Partial<Action> = {}) =>
		action(op, user, { channel: room, ...extra });
	const rest: Transport = {
		async exists() {
			return true;
		},
		async board() {
			return "777";
		},
		async reply() {},
	};
	const create = command("create", "1");
	const lobby = (await stores[0].apply(create)).game;
	assert.ok(lobby);
	await stores[0].publish(lobby, create, rest);
	for (const user of ["2", "3"]) await stores[1].apply(command("join", user));
	let game = (await stores[0].apply(command("start", "1"), rest)).game;
	assert.ok(game);
	for (let turn = 0; game.phase === "ACTIVE"; turn++) {
		assert.ok(turn < 500);
		const store = stores[turn % 2],
			other = stores[1 - (turn % 2)];
		const before: Game = await other.current(game);
		assert.deepEqual(before, game);
		const actor = before.current;
		const card = before.seats
			.find((s) => s.id === actor)
			?.hand.find((c) => legal(before, c).length);
		assert.ok(card);
		const pick = command("pick", actor, {
			game: before.id,
			rev: before.rev,
			card,
		});
		let outcome = await store.apply(pick);
		if (["5", "10", "Q"].includes(rank(card))) {
			assert.equal(outcome.view, "pick");
			assert.deepEqual(await other.current(before), before);
			outcome = await other.apply(
				command("play", actor, {
					game: before.id,
					rev: before.rev,
					card,
					choice: legal(before, card)[0].choice,
				}),
			);
		}
		assert.equal(outcome.view, "played");
		assert.ok(outcome.game);
		game = outcome.game;
		assert.equal(game.rev, before.rev + 1);
	}
	assert.equal(game.phase, "FINISHED");
	assert.equal(game.winner, game.host);
	assert.deepEqual(await stores[1].current(game), game);
});
