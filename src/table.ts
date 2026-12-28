import { type Game, legal } from "./game.js";

export function table(g: Game, user: string) {
	const { id, rev, phase, zh, total, dir, turn, current, host, winner } = g;
	const hand =
		phase === "ACTIVE"
			? g.seats.find((s) => s.id === user && s.status === "in")?.hand
			: undefined;
	return {
		id,
		rev,
		phase,
		zh,
		total,
		dir,
		turn,
		current,
		host,
		winner,
		user,
		seats: g.seats.map(({ id, status, hand }) => ({
			id,
			status,
			count: hand.length,
		})),
		hand: (hand ?? []).map((card) => ({
			card,
			moves: current === user ? legal(g, card) : [],
		})),
		history: g.events.map(({ kind, actor, card, choice, old, total }) => ({
			kind,
			actor,
			card,
			choice,
			old,
			total,
		})),
	};
}
export type Table = ReturnType<typeof table>;
export const operations = [
	"join",
	"start",
	"play",
	"leave",
	"forfeit",
	"rematch",
] as const;
export type Move = {
	op: (typeof operations)[number];
	card?: string;
	choice?: string;
};
