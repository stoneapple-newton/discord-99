import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import { processAction } from "../src/delivery.js";
import { decide } from "../src/flow.js";
import {
	type Action,
	active,
	deck,
	type Game,
	legal,
	lobby,
	rank,
	transition,
} from "../src/game.js";
import { handle } from "../src/http.js";
import { board, reply } from "../src/ui.js";

const a = (op: string, user = "1", extra: Partial<Action> = {}): Action => ({
	id: "123",
	guild: "9",
	channel: "8",
	op,
	user,
	...extra,
});
function setup(n = 4, random = () => 0) {
	let g = lobby(a("create"));
	g.board = "777";
	for (let i = 2; i <= n; i++) g = transition(g, a("join", String(i)));
	return transition(g, a("start"), random);
}
function invariant(g: Game) {
	assert.deepEqual(
		[
			...g.draw,
			...g.discard,
			...g.muck,
			...g.seats.flatMap((p) => p.hand),
		].sort(),
		deck.slice().sort(),
	);
	assert.ok(g.total >= 0 && g.total <= 99);
	for (const s of g.seats)
		assert.equal(s.hand.length, s.status === "in" ? 5 : 0);
	if (g.phase === "ACTIVE")
		assert.ok(
			active(g).some(
				(p) => p.id === g.current && p.hand.some((c) => legal(g, c).length),
			),
		);
	if (g.phase === "FINISHED")
		assert.deepEqual(
			active(g).map((p) => p.id),
			[g.winner],
		);
}
function fixture(hands: string[], total = 99) {
	const g = setup(hands.length);
	g.total = total;
	const fixed = hands.map((h) => h.split(" "));
	g.draw = deck.filter((c) => !fixed.flat().includes(c));
	g.seats.forEach((p, i) => {
		p.hand = fixed[i].concat(g.draw.splice(0, 5 - fixed[i].length));
	});
	const i = g.draw.indexOf("9♣");
	if (i >= 0) g.draw.push(...g.draw.splice(i, 1));
	invariant(g);
	return g;
}
const play = (card: string, choice?: string, user = "1") =>
	a("play", user, { card, choice });
test("all totals, every physical card and both signs", () => {
	const g = setup();
	for (let i = 0; i <= 99; i++) {
		g.total = i;
		for (const c of deck) {
			const r = rank(c);
			const results = legal(g, c).map((o) => o.total);
			if (["10", "Q"].includes(r)) {
				const n = r === "10" ? 10 : 20;
				assert.deepEqual(
					results,
					[i - n, i + n].filter((x) => x >= 0 && x <= 99),
				);
			} else if (["J", "4", "5", "K"].includes(r))
				assert.ok(
					results.length && results.every((x) => x === (r === "K" ? 99 : i)),
				);
			else {
				const sum = i + (r === "A" ? 1 : Number(r));
				assert.deepEqual(results, sum <= 99 ? [sum] : []);
			}
		}
	}
});
test("exact effects, order, rejected inputs preserve state", () => {
	for (const [c, t, choice, result] of [
		["A♠", 98, undefined, 99],
		["10♣", 90, "-", 80],
		["Q♣", 79, "+", 99],
		["K♥", 0, undefined, 99],
		["K♥", 99, undefined, 99],
		["J♥", 33, undefined, 33],
	] as const) {
		const g = fixture([c, "J♣"], t),
			n = transition(g, play(c, choice));
		assert.equal(n.total, result);
		assert.equal(n.current, "2");
		assert.equal(n.draw.length, g.draw.length - 1);
		assert.deepEqual(n.discard, [c]);
		invariant(n);
	}
	for (const n of [2, 4]) {
		const g = transition(
			fixture(["4♥", ...["J♥", "J♠", "J♣"].slice(0, n - 1)]),
			play("4♥"),
		);
		assert.equal(g.dir, -1);
		assert.equal(g.current, String(n));
	}
	const g = fixture(["5♠ 2♥ Q♥ 10♥", "J♠", "2♣", "J♥"], 98),
		before = structuredClone(g);
	for (const action of [
		play("2♥"),
		play("Q♥", "+"),
		play("10♥", "+"),
		play("5♠", "1"),
		play("5♠", "9"),
		play("5♠"),
		play("Q♥"),
		play("J♠"),
	])
		assert.throws(() => transition(g, action));
	assert.deepEqual(g, before);
	g.total = 0;
	const n = transition(g, play("5♠", "3"));
	assert.equal(n.current, "3");
	assert.equal(transition(n, play("2♣", undefined, "3")).current, "4");
});
const weak = "A♥ 2♥ 3♥ 6♥ 7♥";
test("cascade returns to actor after draw, hides returned cards", () => {
	const g = fixture(["5♠ A♣ 2♣ 3♣ 6♣", "J♥", "K♥", weak]);
	const action = { ...play("5♠", "4"), rev: g.rev };
	const result = decide(g, action),
		n = result.game as Game;
	invariant(n);
	assert.deepEqual(
		n.events.slice(-2).map((e) => e.actor),
		["4", "1"],
	);
	assert.equal(n.current, "2");
	assert.equal(n.host, "2");
	assert.equal(n.muck.length, 10);
	assert.equal(n.draw.length, g.draw.length - 1);
	assert.match(JSON.stringify(reply(result, action)), /Eliminated/);
	for (const view of [
		board(n),
		reply(result, action),
		...["hand", "history", "rules", "play", "table", "cancel"].map((op) =>
			reply(decide(n, a(op, "8")), a(op, "8")),
		),
	]) {
		const json = JSON.stringify(view);
		for (const c of [...n.muck, ...n.draw, ...active(n).flatMap((p) => p.hand)])
			assert.ok(!json.includes(c));
	}
	assert.equal(decide(n, a("hand")).view, "denied");
});
test("winner precedence, consecutive removals and recycling", () => {
	const n = transition(
		fixture(["K♠ A♣ 2♣ 3♣ 6♣", weak, "A♦ 2♦ 3♦ 6♦ 7♦"]),
		play("K♠"),
	);
	invariant(n);
	assert.equal(n.winner, "1");
	assert.equal(n.muck.length, 10);
	let g = transition(fixture(["J♥", "J♦", "J♠"]), a("forfeit", "3"));
	assert.equal(g.current, "1");
	g.discard = g.draw.splice(0);
	g = transition(g, play("J♥"));
	invariant(g);
	assert.deepEqual(g.discard, ["J♥"]);
	assert.equal(g.muck.length, 0);
	g = transition(g, a("forfeit", "2"));
	assert.equal(g.winner, "1");
});
test("choices, host, moderator and lifecycle authorization", () => {
	let g = lobby(a("create"));
	assert.equal(transition(g, a("join")), g);
	assert.equal(transition(g, a("leave")).phase, "CANCELLED");
	g = transition(g, a("join", "2"));
	assert.equal(transition(g, a("leave")).host, "2");
	assert.equal(decide(g, a("start", "2")).view, "denied");
	g = fixture(["Q♥ 5♥", "J♥", "J♠"]);
	for (const card of ["Q♥", "5♥"]) {
		const o = decide(g, a("pick", "1", { card, rev: g.rev }));
		assert.equal(o.view, "pick");
		assert.equal(o.game, g);
		assert.equal(decide(g, a("hand")).game, g);
	}
	const h = transition(g, a("forfeit", "3"));
	assert.equal(decide(h, { ...play("5♥", "3"), rev: g.rev }).view, "repick");
	assert.throws(() => transition(h, play("5♥", "3")));
	const f = transition(g, a("forfeit"));
	assert.equal(f.current, "2");
	assert.equal(f.host, "2");
	for (const op of ["cancel", "cancelled", "hand", "play"])
		assert.equal(decide(g, a(op, "7", { rev: g.rev })).view, "denied");
	assert.equal(decide(g, a("cancel", "7", { mod: true })).view, "cancel");
	const end = transition(g, a("cancelled", "7", { mod: true }));
	assert.equal(end.winner, undefined);
	assert.throws(() => transition(end, play("Q♥", "-")));
	assert.equal(decide(end, a("rematch", "7")).view, "denied");
	assert.equal(decide(g, a("rematch")).view, "conflict");
});
function inspect(x: ReturnType<typeof board>) {
	assert.equal(x.flags, 32768);
	assert.ok(!("content" in x || "embeds" in x));
	const ids: string[] = [];
	JSON.stringify(x, (k, v) => {
		if (k === "custom_id") {
			assert.ok(v.length <= 100);
			ids.push(v);
		}
		if (v?.type === 1) assert.ok(v.components.length <= 5);
		return v;
	});
	assert.equal(new Set(ids).size, ids.length);
}

test("seeded Discord panels through finish and rematch", () => {
	let seed = 77;
	const random = () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
	const seen = new Set<string>();
	for (let i = 0; i < 35; i++) {
		let g = decide(undefined, a("create", "1", { zh: !!(i % 2) })).game as Game;
		g.board = "777";
		for (let j = 2; j <= 2 + (i % 7); j++)
			g = decide(g, a("join", String(j))).game as Game;
		g = decide(g, a("start"), random).game as Game;
		assert.equal(g.total, 0);
		assert.equal(g.dir, 1);
		for (let step = 0; g.phase === "ACTIVE"; step++) {
			assert.ok(step < 2000);
			invariant(g);
			inspect(board(g));
			const p = active(g).find(
				(s) => s.id === g.current,
			) as Game["seats"][number];
			const hand = a("hand", p.id);
			inspect(reply(decide(g, hand), hand));
			const card = p.hand.find((c) => legal(g, c).length) as string;
			seen.add(rank(card));
			const pick = a("pick", p.id, { rev: g.rev, card });
			let o = decide(g, pick, random);
			if (o.view === "pick") {
				inspect(reply(o, pick));
				o = decide(
					g,
					{ ...pick, op: "play", choice: legal(g, card)[0].choice },
					random,
				);
			}
			assert.equal(o.view, "played");
			g = o.game as Game;
		}
		invariant(g);
		assert.equal(g.phase, "FINISHED");
		assert.throws(() => transition(g, play("J♠")));
		const fresh = decide(g, a("rematch", "2", { id: "432" })).game as Game;
		assert.equal(fresh.seats.length, 1);
		assert.equal(fresh.host, "2");
		assert.notEqual(fresh.id, g.id);
	}
	assert.equal(seen.size, 13);
});
test("signed raw HTTP, private defer independent of continuation", async () => {
	const keys = generateKeyPairSync("ed25519");
	const key = keys.publicKey
		.export({ format: "der", type: "spki" })
		.toString("hex")
		.slice(-64);
	const queue: Action[] = [];
	const pending = Promise.withResolvers<void>();
	let done = false;
	function send(data: object, bad = false) {
		const body = JSON.stringify({ application_id: "1", ...data }),
			ts = String(Math.floor(Date.now() / 1000));
		const sig = sign(null, Buffer.from(ts + body), keys.privateKey).toString(
			"hex",
		);
		return handle(
			new Request("https://localhost", {
				method: "POST",
				body: body + (bad ? " " : ""),
				headers: { "x-signature-ed25519": sig, "x-signature-timestamp": ts },
			}),
			"1",
			key,
			(x) => {
				queue.push(x);
				return pending.promise.then(() => {
					done = true;
				});
			},
		);
	}
	assert.equal((await send({ type: 1 }, true)).status, 401);
	assert.deepEqual(await (await send({ type: 1 })).json(), { type: 1 });
	const base = {
		type: 2,
		id: "2",
		guild_id: "3",
		channel_id: "4",
		channel: { id: "4", type: 0 },
		member: { user: { id: "5" } },
		token: "fixture",
		data: {
			name: "99",
			type: 1,
			options: [{ name: "create", type: 1, options: [] }],
		},
	};
	const time = performance.now();
	assert.deepEqual(await (await send(base)).json(), {
		type: 5,
		data: { flags: 64 },
	});
	const ms = performance.now() - time;
	console.log("Local defer ms", ms);
	assert.ok(ms < 3000);
	assert.equal(done, false);
	pending.resolve();
	await send({
		...base,
		type: 3,
		message: { flags: 32832, id: "7" },
		data: { component_type: 3, custom_id: "123:4:play:5♥", values: ["6"] },
	});
	assert.equal(queue[1].choice, "6");
	for (const custom_id of [
		"123:4:play:5♥:6",
		"123:4:play:J♥",
		"123:4:pick:10♠:+",
		"123:4:forfeit:Q♥",
	]) {
		const response = await send({
			...base,
			type: 3,
			message: { flags: 32832, id: "7" },
			data: { component_type: 2, custom_id },
		});
		assert.equal(response.status, 400);
	}
	await send({ ...base, channel: { id: "4", type: 11 } });
	assert.equal(queue.length, 2);
});

test("cross-channel requests, forged choices and stale permissions", () => {
	const g = fixture(["Q♥ 5♠", "J♥", "J♦"], 90);
	assert.equal(decide(g, a("hand", "1", { channel: "7" })).game, undefined);
	assert.equal(
		decide(
			g,
			a("play", "1", { game: "88", rev: g.rev, card: "5♠", choice: "2" }),
		).view,
		"conflict",
	);
	assert.equal(decide(g, a("cancel", "7", { mod: true })).view, "cancel");
	assert.equal(
		decide(g, a("cancelled", "7", { mod: false, rev: g.rev })).view,
		"denied",
	);
	const pick = a("pick", "1", { card: "Q♥", rev: g.rev });
	const panel = reply(decide(g, pick), pick);
	const signs: boolean[] = [];
	JSON.stringify(panel, (_, v) => {
		if (v?.custom_id?.includes(":play:")) signs.push(v.disabled);
		return v;
	});
	assert.deepEqual(signs, [false, true]);
	const next = transition(g, a("forfeit", "3"));
	assert.equal(
		decide(next, { ...pick, op: "play", choice: "-" }).view,
		"stale",
	);
	const corrupt = fixture(["J♣", "J♥"]);
	corrupt.draw = [];
	assert.throws(() => transition(corrupt, play("J♣")), /empty deck/);
	assert.equal(corrupt.discard.length, 0);
});

test("completed component actions require a revision", () => {
	const g = fixture(["J♥", "J♠"]);
	for (const op of ["play", "pick", "cancelled", "forfeit"]) {
		const result = decide(g, a(op, "1", { card: "J♥" }));
		assert.equal(result.view, "stale");
		assert.equal(result.game, g);
	}
});

test("obsolete rematch controls cannot create a new game", () => {
	const finished = transition(fixture(["J♥", "J♠"]), a("forfeit", "2"));
	const request = a("rematch", "1", {
		game: finished.id,
		message: finished.board,
		rev: finished.rev - 1,
	});
	const rejected = decide(finished, request);
	assert.equal(rejected.view, "stale");
	assert.equal(rejected.game, finished);
	assert.equal(
		decide(finished, { ...request, rev: finished.rev }).game?.phase,
		"LOBBY",
	);
});

test("both languages distinguish stale table, missing board and rematch guidance", () => {
	for (const zh of [false, true]) {
		const g = lobby(a("create", "1", { zh }));
		const create = a("create", "2");
		assert.match(JSON.stringify(reply(decide(g, create), create)), /99 table/);
		g.board = "78";
		const join = a("join", "2", { game: g.id, message: g.board, rev: 0 });
		const stale = JSON.stringify(reply(decide(g, join), join));
		assert.match(stale, zh ? /牌桌已更新/ : /table changed/);
		assert.match(stale, /channels\/9\/8\/78/);
		const old = a("rematch", "1", { game: "99", message: "12", rev: 1 });
		const conflict = JSON.stringify(reply(decide(g, old), old));
		assert.ok(conflict.includes("/99 table"));
		assert.ok(conflict.includes("/channels/9/8/78"));
		const closed = transition(g, a("cancelled"));
		assert.match(JSON.stringify(board(closed)), zh ? /重新加入/ : /join again/);
	}
});

test("a target leaving during publication rebuilds the preview without playing", async () => {
	const before = fixture(["5♠", "J♥", "J♠"]);
	const after = transition(before, a("forfeit", "2"));
	const expected = structuredClone(after);
	for (const op of ["pick", "play"]) {
		const request = a(op, "1", {
			game: before.id,
			rev: before.rev,
			card: "5♠",
			choice: op === "play" ? "2" : undefined,
		});
		let panel = "";
		await processAction(
			request,
			{
				async apply(action) {
					return decide(op === "play" ? after : before, action);
				},
				async publish() {
					return undefined;
				},
				async current() {
					return after;
				},
			},
			{
				async exists() {
					return true;
				},
				async board() {
					return "777";
				},
				async reply(data) {
					panel = JSON.stringify(data);
				},
			},
		);
		assert.match(panel, /Choose again/);
		assert.ok(panel.includes([after.id, after.rev, "play", "5♠"].join(":")));
		assert.ok(panel.includes('"value":"3"'));
		assert.ok(!panel.includes('"value":"2"'));
		assert.deepEqual(after, expected);
	}
});
