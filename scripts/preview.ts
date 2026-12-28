import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { decide } from "../src/flow.js";
import { lobby } from "../src/game.js";
import { table } from "../src/table.js";

// Local fixture only. No tokens, database or production API.
const actor = {
	id: "100",
	user: "101",
	guild: "200",
	channel: "300",
	op: "create",
	zh: process.argv.includes("--zh"),
};
let state = { ...lobby(actor), board: "400" };
let next = 500;
const files = new Map([
	["/", "text/html"],
	["/table.css", "text/css"],
	["/table.js", "text/javascript"],
]);
createServer(async (req, res) => {
	try {
		const path = req.url?.split("?")[0] ?? "";
		if (files.has(path)) {
			const bytes = await readFile(
				`public${path === "/" ? "/index.html" : path}`,
			);
			res
				.writeHead(200, { "Content-Type": `${files.get(path)}; charset=utf-8` })
				.end(bytes);
			return;
		}
		if (path !== "/.proxy/api/activity" || req.method !== "POST") {
			res.writeHead(404).end();
			return;
		}
		let body = "";
		for await (const part of req) body += part;
		const m = JSON.parse(body);
		let notice: string | undefined;
		if (m.op !== "read") {
			const result = decide(state, {
				...m,
				user: actor.user,
				channel: actor.channel,
				guild: actor.guild,
				id: String(next++),
			});
			if (result.game) state = { ...result.game, board: "400" };
			if (!["ok", "played"].includes(result.view)) notice = result.view;
		}
		res
			.writeHead(200, { "Content-Type": "application/json" })
			.end(JSON.stringify({ table: table(state, actor.user), notice }));
	} catch {
		res.writeHead(400).end();
	}
}).listen(4199, "127.0.0.1", () =>
	console.log("Local CPU preview at http://127.0.0.1:4199"),
);
