import {
	type Action,
	active,
	check,
	Denial,
	type Game,
	legal,
	lobby,
	rank,
	transition,
} from "./game.js";
export type Outcome = {
	game?: Game;
	view: string;
	duplicate?: boolean;
	receipt?: { revision: number | null; zh: boolean };
};
export function decide(
	g: Game | undefined,
	a: Action,
	random = Math.random,
): Outcome {
	try {
		if (g && (g.guild !== a.guild || g.channel !== a.channel))
			return { view: "missing" };
		if (a.op === "create") {
			check(!g || ["FINISHED", "CANCELLED"].includes(g.phase), "conflict");
			return { game: lobby(a), view: "ok" };
		}
		if (!g && a.op === "rules") return { view: "rules" };
		check(g, "missing");
		check(!a.game || a.game === g.id, "conflict");
		if (a.message) check(g.board === a.message, "conflict");
		if (a.message || ["pick", "play", "forfeit", "cancelled"].includes(a.op))
			check(Number.isSafeInteger(a.rev), "stale");
		const player = active(g).find((p) => p.id === a.user);
		const open = g.phase === "ACTIVE" || g.phase === "LOBBY";
		if ((a.op === "forfeit" || a.op === "cancelled") && a.rev !== g.rev)
			throw new Denial("stale");
		switch (a.op) {
			case "rematch":
				check(!open, "conflict");
				check(a.rev === undefined || a.rev === g.rev, "stale");
				check(
					g.seats.some((s) => s.id === a.user) ||
						(!g.seats.length && g.host === a.user),
					"denied",
				);
				return { game: lobby({ ...a, zh: g.zh }), view: "ok" };
			case "table":
			case "history":
			case "rules":
			case "back":
				return { game: g, view: a.op };
			case "hand":
				check(player && g.phase === "ACTIVE", "denied");
				return { game: g, view: "hand" };
			case "cancel":
				check(open && (g.host === a.user || a.mod), "denied");
				return { game: g, view: "cancel" };
			case "leave":
				if (g.phase === "ACTIVE") {
					check(player, "denied");
					return { game: g, view: "leave" };
				}
				break;
			case "pick":
			case "play": {
				check(
					player && g.phase === "ACTIVE" && g.current === a.user,
					a.rev !== g.rev ? "stale" : "denied",
				);
				check(
					a.card && player.hand.includes(a.card) && legal(g, a.card).length,
					a.rev !== g.rev ? "stale" : "invalid",
				);
				if (a.op === "pick" && ["5", "Q", "10"].includes(rank(a.card)))
					return { game: g, view: a.rev === g.rev ? "pick" : "repick" };
				if (a.rev !== g.rev && rank(a.card) === "5")
					return { game: g, view: "repick" };
				break;
			}
		}
		return {
			game: transition(g, a.op === "pick" ? { ...a, op: "play" } : a, random),
			view: a.op === "pick" || a.op === "play" ? "played" : "ok",
		};
	} catch (e) {
		if (e instanceof Denial) return { game: g, view: e.message };
		throw e;
	}
}
export interface Store {
	current(game: Game): Promise<Game>;
	apply(a: Action, transport?: Transport): Promise<Outcome>;
	publish(
		game: Game,
		a: Action,
		transport: Transport,
	): Promise<string | undefined>;
}
export interface Transport {
	exists(g: Game): Promise<boolean>;
	board(g: Game): Promise<string>;
	reply(panel: object): Promise<void>;
}
