import { setTimeout as sleep } from "node:timers/promises";
import { decide, type Store, type Transport } from "./flow.js";
import type { Action, Game } from "./game.js";
import { DeliveryError } from "./storage.js";
import { board, reply } from "./ui.js";
export class Discord implements Transport {
	constructor(
		private app: string,
		private token: string,
		private bot: string,
		private send = fetch,
	) {}
	private async request(
		path: string,
		method: string,
		data: object | undefined,
		bot: boolean,
	) {
		for (let i = 0; i < 2; i++) {
			let res: Response;
			try {
				res = await this.send(`https://discord.com/api/v10/${path}`, {
					method,
					body: JSON.stringify(data),
					headers: {
						"Content-Type": "application/json",
						...(bot ? { Authorization: `Bot ${this.bot}` } : {}),
					},
					signal: AbortSignal.timeout(3500),
				});
			} catch {
				if (!i) continue;
				throw new DeliveryError("network");
			}
			if (res.ok) return res;
			if (res.status === 429) {
				const body = await res.json().catch(() => ({}));
				const delay =
					Number(res.headers.get("retry-after") ?? body.retry_after) || 1;
				if (!i && delay <= 1) {
					await sleep(delay * 1000);
					continue;
				}
				throw new DeliveryError("rate", delay);
			}
			if (res.status === 404) throw new DeliveryError("missing");
			if (res.status === 403) throw new DeliveryError("permissions");
			if (i || res.status < 500) throw new DeliveryError("discord");
		}
		throw new DeliveryError("network");
	}
	async exists(g: Game) {
		const res = await this.request(
			`channels/${g.channel}/messages/${g.board}`,
			"GET",
			undefined,
			true,
		);
		return res.ok;
	}
	async board(g: Game) {
		const path = `channels/${g.channel}/messages`;
		const payload = board(g);
		if (g.board) {
			await this.request(`${path}/${g.board}`, "PATCH", payload, true);
			return g.board;
		}
		const res = await this.request(
			path,
			"POST",
			{ ...payload, nonce: g.id, enforce_nonce: true },
			true,
		);
		const { id } = await res.json();
		if (!/^\d+$/.test(id)) throw new DeliveryError("discord");
		return String(id);
	}
	async reply(panel: object) {
		await this.request(
			`webhooks/${this.app}/${this.token}/messages/@original`,
			"PATCH",
			panel,
			false,
		);
	}
}
export async function processAction(
	a: Action,
	store: Store,
	transport: Transport,
) {
	const start = Date.now();
	const log = {
		action: a.op,
		id: a.id,
		game: a.game,
		revision: a.rev,
		category: "ok",
	};
	try {
		const o = await store.apply(a, transport);
		log.game = o.game?.id;
		log.revision = o.game?.rev;
		// A superseded control may link to the current game, but cannot publish it.
		const error =
			o.game && o.view !== "conflict"
				? await store.publish(o.game, a, transport).catch(() => "pending")
				: undefined;
		// A board edit can outlast a turn or a forfeit. Never send the earlier hand.
		if (
			o.game &&
			["hand", "pick", "repick", "played", "cancel", "leave"].includes(o.view)
		) {
			const latest = await store.current(o.game);
			if (latest.rev !== o.game.rev && !["hand", "played"].includes(o.view)) {
				// Only re-evaluate previews. Never execute a completed choice twice.
				if (o.view === "pick" || o.view === "repick") {
					const preview = decide(latest, {
						...a,
						op: "pick",
						choice: undefined,
					});
					o.view = preview.view === "repick" ? "repick" : "stale";
				} else o.view = "stale";
			}
			o.game = latest;
		}
		log.category = error ?? o.view;
		await transport.reply(reply(o, a, error));
	} catch (e) {
		log.category = e instanceof DeliveryError ? e.category : "unconfirmed";
		if (!(e instanceof DeliveryError))
			await transport.reply(reply({ view: "again" }, a)).catch(() => {});
	} finally {
		console.info({ ...log, ms: Date.now() - start });
	}
}
