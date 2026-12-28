import { waitUntil } from "@vercel/functions";
import { Discord, processAction } from "../src/delivery.js";
import { handle } from "../src/http.js";
import { database, Postgres } from "../src/storage.js";
import { panel } from "../src/ui.js";

let store: Postgres | undefined;
async function respond(req: Request) {
	const {
		DISCORD_APPLICATION_ID: app,
		DISCORD_PUBLIC_KEY: key,
		DISCORD_BOT_TOKEN: bot,
		DATABASE_URL: url,
	} = process.env;
	if (
		!app ||
		!key ||
		!/^[a-f0-9]{64}$/i.test(key) ||
		!bot ||
		!url ||
		!/^postgres(ql)?:\/\//.test(url)
	)
		return new Response("Discord and PostgreSQL configuration required", {
			status: 503,
		});
	return handle(req, app, key, (a, token) => {
		store ??= new Postgres(database(url));
		const discord = new Discord(app, token, bot);
		if (a.op === "code") {
			const code =
				process.env.DISCORD_ACTIVITY === "true"
					? store.gameCode(a)
					: Promise.resolve(null);
			waitUntil(
				code
					.catch(() => null)
					.then((value) =>
						discord.reply(
							panel(
								value
									? `Private game code · 遊戲驗證碼 (3 min)\n\`\`\`\n${value}\n\`\`\`\nOnly enter this in 99. Never share it. 請勿分享。`
									: "Game code unavailable. 暫時無法取得驗證碼。",
							),
						),
					),
			);
		} else waitUntil(processAction(a, store, discord));
	});
}
export default { fetch: respond };
