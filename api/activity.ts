import { activity } from "../src/activity.js";
import { Discord } from "../src/delivery.js";
import { database, Postgres } from "../src/storage.js";

let store: Postgres | undefined;
async function respond(req: Request) {
	const {
		DISCORD_ACTIVITY,
		DISCORD_APPLICATION_ID: app,
		DISCORD_PUBLIC_KEY: key,
		DISCORD_BOT_TOKEN: bot,
		DATABASE_URL: url,
	} = process.env;
	if (DISCORD_ACTIVITY !== "true" || !app || !key || !bot || !url)
		return new Response(null, { status: 503 });
	store ??= new Postgres(database(url));
	return activity(req, app, key, store, new Discord(app, "", bot));
}
export default { fetch: respond };
