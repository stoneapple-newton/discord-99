import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { decide, type Outcome, type Store, type Transport } from "./flow.js";
import type { Action, Game } from "./game.js";
export class DeliveryError extends Error {
	constructor(
		public category: "missing" | "permissions" | "rate" | "network" | "discord",
		public delay = 0,
	) {
		super(category);
	}
}
export function database(url: string | undefined) {
	if (!url || !/^postgres(ql)?:\/\//.test(url))
		throw Error("DATABASE_URL required");
	const pool = new Pool({
		connectionString: url,
		max: 4,
		connectionTimeoutMillis: 4000,
		idleTimeoutMillis: 10000,
		statement_timeout: 5000,
	});
	pool.on("error", () => console.error("database connection lost"));
	return pool;
}
function read(row?: { state: Game; board: string | null }): Game | undefined {
	if (row) return { ...row.state, board: row.board ?? undefined };
}
export class Postgres implements Store {
	constructor(
		public pool: Pool,
		private random = Math.random,
	) {}
	async apply(a: Action, transport?: Transport): Promise<Outcome> {
		// Probe the host's canonical lobby outside locks. Recheck identity after locking.
		let verified: string | undefined;
		if (a.op === "start" && transport) {
			const candidate = read(
				(
					await this.pool.query(
						"SELECT state,board FROM games WHERE guild=$1 AND channel=$2 AND phase='LOBBY'",
						[a.guild, a.channel],
					)
				).rows[0],
			);
			if (
				candidate?.board &&
				candidate.host === a.user &&
				(await transport.exists(candidate).catch(() => false))
			)
				verified = candidate.board;
		}
		const c = await this.pool.connect();
		try {
			await c.query("BEGIN");
			// Serialize even when the channel has no game row yet.
			await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
				`${a.guild}:${a.channel}`,
			]);
			const { rows } = await c.query(
				"SELECT state,board FROM games WHERE guild=$1 AND channel=$2 ORDER BY sequence DESC LIMIT 1 FOR UPDATE",
				[a.guild, a.channel],
			);
			const previous = read(rows[0]);
			const dup = (
				await c.query("SELECT * FROM interactions WHERE id=$1", [a.id])
			).rows[0];
			if (dup) {
				await c.query("COMMIT");
				if (
					dup.actor !== a.user ||
					dup.game !== previous?.id ||
					dup.kind !== a.op
				)
					return { game: previous, view: "conflict", duplicate: true };
				return { game: previous, view: dup.outcome, duplicate: true };
			}
			const outcome = decide(previous, a, this.random);
			if (
				a.op === "start" &&
				outcome.view === "ok" &&
				(!verified || verified !== previous?.board)
			) {
				outcome.game = previous;
				outcome.view = "repair";
			}
			const g = outcome.game;
			if (g && g !== previous) {
				const state = { ...g, board: undefined };
				if (g.id !== previous?.id)
					await c.query(
						"INSERT INTO games(id,guild,channel,state) VALUES($1,$2,$3,$4)",
						[g.id, g.guild, g.channel, state],
					);
				else
					await c.query(
						"UPDATE games SET state=$2,dirty=true,updated_at=now() WHERE id=$1",
						[g.id, state],
					);
			}
			await c.query(
				"INSERT INTO interactions(id,actor,game,kind,outcome,revision) VALUES($1,$2,$3,$4,$5,$6)",
				[a.id, a.user, g?.id, a.op, outcome.view, g?.rev],
			);
			await c.query("COMMIT");
			return outcome;
		} catch (e) {
			await c.query("ROLLBACK").catch(() => {});
			throw e;
		} finally {
			c.release();
		}
	}
	async publish(game: Game, a: Action, transport: Transport) {
		const lease = randomUUID();
		const { rows } = await this.pool.query(
			`UPDATE games SET lease=$2,until_at=now()+interval '30 seconds',dirty=true
 WHERE id=$1 AND (dirty OR $3) AND (until_at IS NULL OR until_at<now()) RETURNING state,board`,
			[game.id, lease, a.op === "table"],
		);
		const g = read(rows[0]);
		if (!g) {
			const current = (
				await this.pool.query("SELECT board,dirty FROM games WHERE id=$1", [
					game.id,
				])
			).rows[0];
			game.board = current.board ?? undefined;
			return current.dirty ? "pending" : undefined;
		}
		const canCreate =
			(a.op === "table" || a.op === "create" || a.op === "rematch") &&
			(g.host === a.user || g.seats.some((p) => p.id === a.user));
		try {
			if (g.board) {
				try {
					await transport.board(g);
				} catch (e) {
					if (!(e instanceof DeliveryError && e.category === "missing"))
						throw e;
					g.board = undefined;
				}
			}
			if (!g.board) {
				if (!canCreate) throw new DeliveryError("missing");
				g.board = await transport.board(g);
			}
			game.board = g.board;
			const result = await this.pool.query(
				`UPDATE games SET board=$3,rendered=$4,dirty=revision<>$4,lease=NULL,until_at=NULL,last_error=NULL
 WHERE id=$1 AND lease=$2 RETURNING dirty`,
				[g.id, lease, g.board, g.rev],
			);
			if (!result.rowCount) {
				// A suspended worker may have finished a late edit after losing its lease.
				await this.pool.query("UPDATE games SET dirty=true WHERE id=$1", [
					g.id,
				]);
				return "pending";
			}
			return result.rows[0].dirty ? "pending" : undefined;
		} catch (e) {
			const failure =
				e instanceof DeliveryError ? e : new DeliveryError("network");
			game.board = g.board;
			await this.pool.query(
				`UPDATE games SET board=$3,dirty=true,lease=NULL,last_error=$4,until_at=now()+$5*interval '1 second'
 WHERE id=$1 AND lease=$2`,
				[g.id, lease, g.board, failure.category, failure.delay],
			);
			return ["permissions", "missing"].includes(failure.category)
				? "repair"
				: "pending";
		}
	}
}
