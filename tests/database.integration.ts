import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Discord } from "../src/delivery.js";
import type { Transport } from "../src/flow.js";
import { type Action, type Game, legal } from "../src/game.js";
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
	await pool.query(await readFile("migrations/001.sql", "utf8"));
	console.log(
		"PostgreSQL",
		(await pool.query("SHOW server_version")).rows[0].server_version,
	);
	const load = async () =>
		(await pool.query("SELECT * FROM games WHERE channel=$1", [channel]))
			.rows[0];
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
	await db.publish(g, action("table"), rest);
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
	const delayed = db.publish(after, table, {
		...rest,
		async board() {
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
	assert.equal((await load()).dirty, true);
	await db.publish(next, table, rest);
	assert.equal((await load()).rendered, next.rev);
	const deleted = {
		...rest,
		async board(x: Game) {
			if (x.board) throw new DeliveryError("missing");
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
});
