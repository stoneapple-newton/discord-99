export const CPU = "cpu";
export const deck = "A 2 3 4 5 6 7 8 9 10 J Q K"
	.split(" ")
	.flatMap((r) => Array.from("♠♥♦♣", (s) => r + s));
export type Action = {
	id: string;
	guild: string;
	channel: string;
	user: string;
	mod?: boolean;
	op: string;
	game?: string;
	rev?: number;
	message?: string;
	card?: string;
	choice?: string;
	zh?: boolean;
};
type Seat = { id: string; status: "in" | "out" | "left"; hand: string[] };
type Event = {
	kind: string;
	actor: string;
	rev: number;
	total: number;
	dir: number;
	old: number;
	card?: string;
	choice?: string;
};
export type Game = {
	id: string;
	guild: string;
	channel: string;
	zh: boolean;
	host: string;
	rev: number;
	phase: "LOBBY" | "ACTIVE" | "CANCELLED" | "FINISHED";
	seats: Seat[];
	total: number;
	dir: number;
	current: string;
	turn: number;
	draw: string[];
	discard: string[];
	muck: string[];
	events: Event[];
	winner?: string;
	board?: string;
};
export class Denial extends Error {}
export function check(ok: unknown, msg = "invalid"): asserts ok {
	if (!ok) throw new Denial(msg);
}
const seat = (id: string): Seat => ({ id, status: "in", hand: [] });
export function lobby(a: Action): Game {
	return {
		id: a.id,
		guild: a.guild,
		channel: a.channel,
		zh: !!a.zh,
		host: a.user,
		rev: 1,
		phase: "LOBBY",
		seats: [seat(a.user)],
		total: 0,
		dir: 1,
		current: "",
		turn: 0,
		draw: [...deck],
		discard: [],
		muck: [],
		events: [],
	};
}
export const active = (g: Game) => g.seats.filter((s) => s.status === "in");
export const rank = (c: string) => c.slice(0, -1);
export function options(g: Game, c: string) {
	const r = rank(c);
	if (r === "5")
		return active(g)
			.filter((s) => s.id !== g.current)
			.map((s) => ({ choice: s.id, total: g.total }));
	if (r === "10" || r === "Q")
		return ["-", "+"].map((choice) => ({
			choice,
			total: g.total + (choice === "+" ? 1 : -1) * (r === "Q" ? 20 : 10),
		}));
	return [
		{
			choice: undefined,
			total:
				r === "K" ? 99 : g.total + ({ A: 1, J: 0, "4": 0 }[r] ?? Number(r)),
		},
	];
}
export const legal = (g: Game, c: string) =>
	options(g, c).filter((o) => o.total >= 0 && o.total <= 99);
function shuffle(cards: string[], random: () => number) {
	for (let i = cards.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[cards[i], cards[j]] = [cards[j], cards[i]];
	}
	return cards;
}
export function transition(state: Game, a: Action, random = Math.random) {
	const g = structuredClone(state);
	const u = a.user,
		p = active(g).find((s) => s.id === u);
	const waiting = g.phase === "LOBBY";
	check(waiting || g.phase === "ACTIVE", "ended");
	if (a.op === "join" && waiting && p) return state;
	check(a.rev === undefined || a.rev === g.rev, "stale");
	g.rev++;
	function record(kind: string, actor = u) {
		g.events.push({
			kind,
			actor,
			rev: g.rev,
			total: g.total,
			dir: g.dir,
			old: state.total,
			...(kind === "play"
				? { card: a.card, ...(a.choice ? { choice: a.choice } : {}) }
				: {}),
		});
	}
	function retire(s: Seat, status: "out" | "left") {
		g.muck.push(...s.hand.splice(0));
		s.status = status;
		record(status, s.id);
		if (s.id === g.host) g.host = active(g)[0].id;
	}
	function next() {
		let i = g.seats.findIndex((s) => s.id === g.current);
		do {
			i = (i + g.dir + g.seats.length) % g.seats.length;
		} while (g.seats[i].status !== "in");
		g.current = g.seats[i].id;
	}
	function resolve() {
		while (active(g).length > 1) {
			const s = active(g).find((s) => s.id === g.current);
			if (!s) throw Error("turn");
			if (s.hand.some((c) => legal(g, c).length)) return;
			retire(s, "out");
			next();
		}
		g.winner = g.host = active(g)[0].id;
		g.phase = "FINISHED";
		g.current = "";
		record("winner", g.host);
	}
	switch (a.op) {
		case "join":
			check(waiting && g.seats.length < 8, "full");
			g.seats.push(seat(u));
			record("join");
			break;
		case "start":
			check(waiting && g.host === u, "denied");
			if (g.seats.length === 1) g.seats.push(seat(CPU));
			check(g.board, "repair");
			g.phase = "ACTIVE";
			shuffle(g.draw, random);
			for (const s of g.seats) s.hand = g.draw.splice(0, 5);
			g.current =
				g.seats[1].id === CPU
					? u
					: g.seats[Math.floor(random() * g.seats.length)].id;
			g.turn = 1;
			record("start");
			break;
		case "cancelled":
			check(g.host === u || a.mod, "denied");
			g.phase = "CANCELLED";
			g.current = "";
			record("cancelled");
			break;
		case "leave":
			check(waiting && p, "denied");
			g.seats = g.seats.filter((s) => s !== p);
			record("leave");
			if (!g.seats.length) {
				g.phase = "CANCELLED";
				record("empty");
			} else g.host = g.seats[0].id;
			break;
		case "forfeit":
			check(!waiting && p, "denied");
			retire(p, "left");
			if (g.current === u) {
				next();
				g.turn++;
			}
			resolve();
			break;
		case "play": {
			check(!waiting && p && g.current === u, "denied");
			const c = a.card;
			check(c && p.hand.includes(c));
			const move = legal(g, c).find((o) => o.choice === a.choice);
			check(move);
			g.total = move.total;
			if (rank(c) === "4") g.dir *= -1;
			p.hand.splice(p.hand.indexOf(c), 1);
			g.discard.push(c);
			record("play");
			if (!g.draw.length)
				g.draw = shuffle(
					[...g.discard.splice(0, g.discard.length - 1), ...g.muck.splice(0)],
					random,
				);
			const replacement = g.draw.pop();
			if (!replacement) throw Error("empty deck");
			p.hand.push(replacement);
			g.turn++;
			if (rank(c) === "5" && a.choice) g.current = a.choice;
			else next();
			resolve();
			break;
		}
		default:
			throw new Denial("invalid");
	}
	// Complete the computer turn before the transaction publishes the board.
	// With two seats every legal play returns control to the human or ends play.
	if (g.current === CPU && g.phase === "ACTIVE") {
		const computer = g.seats.find((s) => s.id === CPU);
		if (!computer) throw Error("Missing computer seat");
		const moves = computer.hand.flatMap((card) =>
			legal(g, card).map(({ choice }) => ({ card, choice })),
		);
		const move = moves[Math.floor(random() * moves.length)];
		return transition(
			g,
			{
				id: a.id,
				guild: g.guild,
				channel: g.channel,
				op: "play",
				user: CPU,
				...move,
			},
			random,
		);
	}
	return g;
}
