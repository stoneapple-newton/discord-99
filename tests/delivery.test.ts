import assert from "node:assert/strict";
import { test } from "node:test";
import api from "../api/interactions.js";
import { Discord, processAction } from "../src/delivery.js";
import { lobby } from "../src/game.js";
import { DeliveryError, database } from "../src/storage.js";

const a = { id: "123", guild: "9", channel: "8", op: "create", user: "1" };
const game = { ...lobby(a), board: "7" };
test("bot channel edits, webhook privacy and bounded transport failures", async () => {
	let calls = 0;
	const client = new Discord("1", "private", "example", async (url, init) => {
		calls++;
		assert.equal(
			String(url),
			"https://discord.com/api/v10/channels/8/messages/7",
		);
		assert.equal(
			new Headers(init?.headers).get("Authorization"),
			"Bot example",
		);
		assert.equal(init?.method, "PATCH");
		assert.deepEqual(JSON.parse(String(init.body)).allowed_mentions, {
			parse: [],
		});
		return calls === 1
			? new Response(null, { status: 429, headers: { "Retry-After": "0.01" } })
			: Response.json({});
	});
	assert.equal(await client.board(game), "7");
	assert.equal(calls, 2);
	const webhook = new Discord("1", "private", "example", async (url, init) => {
		assert.ok(String(url).endsWith("/webhooks/1/private/messages/@original"));
		assert.equal(new Headers(init?.headers).has("Authorization"), false);
		return Response.json({});
	});
	await webhook.reply({});
	for (const [status, category] of [
		[403, "permissions"],
		[404, "missing"],
		[429, "rate"],
		[500, "discord"],
		[0, "network"],
	] as const) {
		let count = 0;
		const fault = new Discord("1", "private", "example", async () => {
			count++;
			if (!status) throw Error();
			return new Response(null, { status, headers: { "Retry-After": "12" } });
		});
		await assert.rejects(
			fault.board(game),
			(e: unknown) => e instanceof DeliveryError && e.category === category,
		);
		assert.equal(count, status === 0 || status === 500 ? 2 : 1);
	}
});
test("uncertain commit never retried automatically", async () => {
	let calls = 0,
		body = "";
	await processAction(
		a,
		{
			async current() {
				throw Error();
			},
			async apply() {
				calls++;
				throw Error("hidden");
			},
			async publish() {
				throw Error();
			},
		},
		{
			async exists() {
				return true;
			},
			async board() {
				throw Error();
			},
			async reply(p) {
				body = JSON.stringify(p);
			},
		},
	);
	assert.equal(calls, 1);
	assert.match(body, /uncertain/);
	assert.ok(!body.includes("hidden"));
});
test("absent durable configuration fails closed", async () => {
	assert.throws(() => database(undefined));
	const old = process.env.DATABASE_URL;
	delete process.env.DATABASE_URL;
	try {
		assert.equal(
			(await api.fetch(new Request("https://localhost", { method: "POST" })))
				.status,
			503,
		);
	} finally {
		if (old) process.env.DATABASE_URL = old;
	}
});

test("board probe distinguishes rate limits from deleted boards", async () => {
	const client = new Discord("1", "private", "example", async (_, init) => {
		assert.equal(init?.method, "GET");
		assert.equal(init.body, undefined);
		return new Response(null, { status: 429, headers: { "Retry-After": "8" } });
	});
	await assert.rejects(
		client.exists(game),
		(e: unknown) =>
			e instanceof DeliveryError && e.category === "rate" && e.delay === 8,
	);
});
