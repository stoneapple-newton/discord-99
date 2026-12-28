import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import test from "node:test";
import { activity } from "../src/activity.js";
import { decide, type Transport } from "../src/flow.js";
import { legal, lobby, transition } from "../src/game.js";
import { handle } from "../src/http.js";
import { table } from "../src/table.js";
import { board } from "../src/ui.js";

const keys = generateKeyPairSync("ed25519");
const key = keys.publicKey
	.export({ format: "der", type: "spki" })
	.toString("hex")
	.slice(-64);
const base = { user: "1", guild: "2", channel: "3", op: "create", id: "4" };
const transport: Transport = {
	async board() {
		return "55";
	},
	async exists() {
		return true;
	},
	async reply() {},
};
const now = Math.floor(Date.now() / 1000);
function request(body: object, changes: object = {}, bad = false) {
	const data = Buffer.from(
		JSON.stringify({
			application_id: "99",
			guild_id: "2",
			channel_id: "3",
			user_id: "1",
			created_at: now,
			expires_at: now + 300,
			...changes,
		}),
	);
	return new Request("https://example.org", {
		method: "POST",
		headers: {
			"content-type": "application/json",
			"x-discord-proxy-payload": data.toString("base64"),
			"x-signature-ed25519": bad
				? ""
				: sign(null, data, keys.privateKey).toString("base64"),
			"x-signature-timestamp": String(now),
		},
		body: JSON.stringify(body),
	});
}
test("Activity launch requires opt-in and bypasses deferred board processing", async (t) => {
	const old = process.env.DISCORD_ACTIVITY;
	t.after(() => {
		if (old === undefined) delete process.env.DISCORD_ACTIVITY;
		else process.env.DISCORD_ACTIVITY = old;
	});
	for (const enabled of [false, true]) {
		process.env.DISCORD_ACTIVITY = String(enabled);
		assert.equal(
			JSON.stringify(board(lobby(base))).includes("Open Game"),
			enabled,
		);
		const raw = JSON.stringify({
			type: 3,
			application_id: "99",
			id: "123",
			token: "t",
			guild_id: "2",
			channel_id: "3",
			channel: { type: 0, id: "3" },
			member: { user: { id: "1" } },
			message: { id: "55", flags: 32768 },
			data: { custom_id: "4:1:activity", component_type: 2 },
		});
		const req = new Request("https://example.org", {
			method: "POST",
			headers: {
				"x-signature-timestamp": String(now),
				"x-signature-ed25519": sign(
					null,
					Buffer.from(now + raw),
					keys.privateKey,
				).toString("hex"),
			},
			body: raw,
		});
		const result = await handle(req, "99", key, () => assert.fail());
		assert.equal((await result.json()).type, enabled ? 12 : 4);
	}
});
test("signed channel and user determine access, private views and legal moves", async () => {
	let g = transition(
		{ ...lobby(base), board: "55" },
		{ ...base, op: "start" },
		() => 0,
	);
	let published = 0;
	const run = (r: Request) =>
		activity(
			r,
			"99",
			key,
			{
				async latest(guild, channel) {
					return guild === g.guild && channel === g.channel ? g : undefined;
				},
				async apply(a) {
					const outcome = decide(g, a, () => 0);
					if (outcome.game) g = outcome.game;
					return outcome;
				},
				async publish() {
					published++;
					return undefined;
				},
			},
			transport,
		);
	const read = { op: "read" };
	const unsigned = request(read);
	unsigned.headers.delete("x-discord-proxy-payload");
	const rejection = await run(unsigned);
	assert.equal(rejection.status, 401);
	assert.deepEqual(await rejection.json(), { reason: "missing-payload" });
	for (const invalid of [
		request(read, {}, true),
		request(read, { expires_at: now }),
		request(read, { application_id: "88" }),
		request(read, { created_at: now - 1 }),
		request(read, { guild_id: null }),
	])
		assert.equal((await run(invalid)).status, 401);
	assert.equal((await run(request({ ...read, user: "2" }))).status, 400);
	assert.equal(
		(await (await run(request(read, { channel_id: "9" }))).json()).table,
		null,
	);
	const response = await run(request(read));
	assert.match(response.headers.get("cache-control") ?? "", /no-store/);
	const view = (await response.json()).table;
	assert.equal(view.hand.length, 5);
	assert.equal(view.draw, undefined);
	assert.equal(view.muck, undefined);
	for (const s of view.seats) assert.equal(s.hand, undefined);
	assert.deepEqual(
		(await (await run(request(read, { user_id: "8" }))).json()).table.hand,
		[],
	);
	const card = g.seats[0].hand.find((c) => legal(g, c).length) ?? "";
	const move = {
		op: "play",
		card,
		choice: legal(g, card)[0].choice,
		game: g.id,
		rev: g.rev,
		request: randomUUID(),
	};
	assert.equal(
		(await (await run(request(move, { user_id: "8" }))).json()).notice,
		"denied",
	);
	assert.equal(
		(await (await run(request({ ...move, card: "X" }))).json()).notice,
		"invalid",
	);
	assert.equal(published, 0);
	await run(request(move));
	assert.equal(published, 1);
	await run(request({ ...move, request: randomUUID() }));
	assert.equal(published, 1);
});
test("own hand only, sign and target choices reflect engine", () => {
	const g = lobby(base);
	g.phase = "ACTIVE";
	g.total = 90;
	g.current = "1";
	g.seats[0].hand = ["Q♥", "5♣", "10♦", "7♥", "9♠"];
	g.seats.push(
		{ id: "2", status: "in", hand: ["K♦", "2♠", "J♥", "6♣", "A♦"] },
		{ id: "3", status: "out", hand: [] },
	);
	g.draw = g.draw.filter((card) => !g.seats.some((s) => s.hand.includes(card)));
	const v = table(g, "1");
	assert.deepEqual(
		v.hand.map((h) => h.moves.map((m) => m.choice)),
		[["-"], ["2"], ["-"], [undefined], [undefined]],
	);
	assert.deepEqual(
		table(g, "2").hand,
		g.seats[1].hand.map((card) => ({ card, moves: [] })),
	);
	assert.deepEqual(table(g, "3").hand, []);
});
