import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import { decide } from "../src/flow.js";
import type { Action, Game } from "../src/game.js";
import { handle } from "../src/http.js";
import { board, reply } from "../src/ui.js";

type Control = {
	type: number;
	custom_id: string;
	disabled?: boolean;
	options?: { value: string }[];
};
function controls(panel: object) {
	const result: Control[] = [];
	let count = 0;
	JSON.stringify(panel, (_, v) => {
		if (v?.type) count++;
		if (v?.custom_id) result.push(v);
		if (v?.label) assert.ok(v.label.length <= 80);
		if (v?.content) assert.ok(v.content.length <= 4000);
		return v;
	});
	assert.ok(count <= 40);
	return result;
}
const keys = generateKeyPairSync("ed25519");
const key = keys.publicKey
	.export({ format: "der", type: "spki" })
	.toString("hex")
	.slice(-64);
for (const zh of [false, true])
	test(`signed button journey ${zh ? "zh-TW" : "en"}`, async () => {
		let game: Game | undefined,
			serial = 100,
			seed = zh ? 15 : 999;
		const random = () => {
			seed = (seed * 16807) % 2147483647;
			return seed / 2147483647;
		};
		async function interact(
			user: string,
			source: string | Control,
			priv = false,
		) {
			const command = typeof source === "string";
			const data = command
				? {
						name: "99",
						type: 1,
						options: [
							{
								name: source,
								type: 1,
								options:
									source === "create"
										? [
												{
													name: "language",
													type: 3,
													value: zh ? "zh-TW" : "en",
												},
											]
										: undefined,
							},
						],
					}
				: {
						custom_id: source.custom_id,
						component_type: source.type,
						values: source.options ? [source.options[0].value] : undefined,
					};
			const body = JSON.stringify({
				type: command ? 2 : 3,
				id: String(++serial),
				application_id: "123",
				guild_id: "9",
				channel_id: "8",
				channel: { id: "8", type: 0 },
				member: { user: { id: user }, permissions: "0" },
				message: command
					? undefined
					: { id: priv ? "55" : "44", flags: priv ? 32832 : 32768 },
				token: "fixture",
				data,
			});
			const ts = String(Math.floor(Date.now() / 1000));
			const sig = sign(null, Buffer.from(ts + body), keys.privateKey).toString(
				"hex",
			);
			const queue: Action[] = [];
			const response = await handle(
				new Request("https://localhost", {
					method: "POST",
					headers: { "x-signature-ed25519": sig, "x-signature-timestamp": ts },
					body,
				}),
				"123",
				key,
				(a) => queue.push(a),
			);
			assert.equal(response.status, 200);
			assert.deepEqual(
				await response.json(),
				priv ? { type: 6 } : { type: 5, data: { flags: 64 } },
			);
			const a = queue[0],
				outcome = decide(game, a, random);
			game = outcome.game;
			assert.ok(game);
			game.board = "44";
			assert.equal(game.zh, zh);
			return reply(outcome, a);
		}
		function current() {
			assert.ok(game);
			return game;
		}
		function button(op: string, panel: object = board(current())) {
			const c = controls(panel).find(
				(b) => b.custom_id.split(":")[2] === op && !b.disabled,
			);
			assert.ok(c, op);
			return c;
		}
		await interact("1", "create");
		for (const id of ["2", "3"]) await interact(id, button("join"));
		await interact("1", button("start"));
		assert.match(
			JSON.stringify(await interact("1", button("rules"))),
			zh ? /順時針/ : /clockwise/,
		);
		const leave = await interact("2", button("leave"));
		await interact("2", button("back", leave), true);
		for (let i = 0; current().phase === "ACTIVE"; i++) {
			assert.ok(i < 1000);
			const user = current().current;
			const other = current().seats.find(
				(p) => p.id !== user && p.status === "in",
			);
			assert.ok(other);
			const inactive = controls(
				await interact(other.id, button("hand")),
			).filter((c) => c.custom_id.includes(":pick:"));
			assert.equal(inactive.length, 5);
			assert.ok(inactive.every((c) => c.disabled));
			const hand = await interact(user, button("hand"));
			const pick = button("pick", hand),
				rev = current().rev;
			let result = await interact(user, pick, true);
			if (current().rev === rev) {
				const back = await interact(user, button("hand", result), true);
				assert.equal(current().rev, rev);
				result = await interact(user, button("pick", back), true);
				await interact(user, button("play", result), true);
			}
			assert.equal(current().rev, rev + 1);
		}
		assert.ok(current().winner);
		const history = await interact("3", button("history"));
		if (current().events.length > 8)
			await interact("3", button("history", history), true);
		await interact("3", button("rematch"));
		assert.equal(current().phase, "LOBBY");
		assert.equal(current().seats.length, 1);

		// Start the rematch alone and exercise the signed controls until it ends.
		assert.match(
			JSON.stringify(board(current())),
			zh ? /與電腦對戰/ : /Play vs CPU/,
		);
		await interact("3", button("start"));
		assert.equal(current().seats[1].id, "cpu");
		assert.equal(current().current, "3");
		for (let i = 0; current().phase === "ACTIVE"; i++) {
			assert.ok(i < 1000);
			assert.equal(current().current, "3");
			const publicBoard = JSON.stringify(board(current()));
			assert.ok(!publicBoard.includes("<@cpu>"));
			for (const card of current().seats[1].hand)
				assert.ok(!publicBoard.includes(card));
			const hand = await interact("3", button("hand"));
			const rev = current().rev;
			const picked = await interact("3", button("pick", hand), true);
			if (current().rev === rev)
				await interact("3", button("play", picked), true);
			assert.ok(current().rev > rev);
		}
		assert.equal(current().phase, "FINISHED");
		assert.ok(
			current().events.some((e) => e.actor === "cpu" && e.kind === "play"),
		);
		await interact("3", button("rematch"));
		assert.deepEqual(
			current().seats.map((s) => s.id),
			["3"],
		);
	});
