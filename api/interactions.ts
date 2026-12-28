import { waitUntil } from "@vercel/functions";
import { Discord, processAction } from "../src/delivery.js";
import { handle } from "../src/http.js";
import { database, Postgres } from "../src/storage.js";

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
		waitUntil(processAction(a, store, new Discord(app, token, bot)));
	});
}
export default { fetch: respond };
