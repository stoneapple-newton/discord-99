import { createHash, randomBytes, randomUUID } from "node:crypto";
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
const digest = (value: string) =>
	createHash("sha256").update(value).digest("hex");
export class Postgres implements Store {
	constructor(
		public pool: Pool,
		private random = Math.random,
	) {}
	async gameCode(a: Action) {
		const code = randomBytes(8).toString("hex");
		await this.pool.query(
			`INSERT INTO activity_access(guild,channel,actor,code_hash,code_until)
			VALUES ($1,$2,$3,$4,now()+interval '3 minutes')
			ON CONFLICT (guild,channel,actor) DO UPDATE SET
			code_hash=excluded.code_hash,code_until=excluded.code_until`,
			[a.guild, a.channel, a.user, digest(code)],
		);
		return code;
	}
	async redeem(code: string, channel: string) {
		const session = randomBytes(32).toString("hex");
		const result = await this.pool.query(
			`UPDATE activity_access
			SET code_hash=NULL,code_until=NULL,session_hash=$3,session_until=now()+interval '2 hours'
			WHERE code_hash=$1 AND channel=$2 AND code_until>now()`,
			[digest(code), channel, digest(session)],
		);
		return result.rowCount ? session : undefined;
	}
	async session(token: string) {
		return (
			await this.pool.query<{ guild: string; channel: string; user: string }>(
				'SELECT guild,channel,actor AS "user" FROM activity_access WHERE session_hash=$1 AND session_until>now()',
				[digest(token)],
			)
		).rows[0];
	}
	async latest(guild: string, channel: string) {
		const result = await this.pool.query(
			"SELECT state,board FROM games WHERE guild=$1 AND channel=$2 ORDER BY sequence DESC LIMIT 1",
			[guild, channel],
		);
		return read(result.rows[0]);
	}
	async current(game: Game) {
		const result = await this.pool.query(
			"SELECT state,board FROM games WHERE id=$1 AND guild=$2 AND channel=$3",
			[game.id, game.guild, game.channel],
		);
		const latest = read(result.rows[0]);
		if (!latest) throw Error("game unavailable");
		return latest;
	}
	private async probe(a: Action, transport: Transport) {
		const { rows } = await this.pool.query(
			"SELECT state,board,probe_after>now() AS limited FROM games WHERE guild=$1 AND channel=$2 AND phase='LOBBY'",
			[a.guild, a.channel],
		);
		const candidate = read(rows[0]);
		if (!candidate?.board || candidate.host !== a.user) return "repair";
		if (rows[0].limited) return "pending";
		try {
			return (await transport.exists(candidate)) ? candidate.board : "repair";
		} catch (e) {
			if (e instanceof DeliveryError) {
				if (e.category === "rate")
					await this.pool.query(
						"UPDATE games SET probe_after=greatest(probe_after,now()+$2*interval '1 second') WHERE id=$1",
						[candidate.id, e.delay],
					);
				if (e.category === "missing" || e.category === "permissions")
					return "repair";
			}
			return "pending";
		}
	}
	async apply(a: Action, transport?: Transport): Promise<Outcome> {
		// Discord I/O stays outside locks. Verify the same board is still canonical below.
		const verified =
			a.op === "start" && transport
				? await this.probe(a, transport)
				: undefined;
		const c = await this.pool.connect();
		try {
			await c.query("BEGIN");
			// Serialize even when the channel has no game row yet.
			await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
				`${a.guild}:${a.channel}`,
			]);
			const { rows } = await c.query(
				"SELECT state,board FROM games WHERE guild=$1 AND channel=$2 AND ($3::text IS NULL OR id=$3) ORDER BY sequence DESC LIMIT 1 FOR UPDATE",
				[a.guild, a.channel, a.op === "history" ? a.game : null],
			);
			const previous = read(rows[0]);
			const dup = (
				await c.query(
					"SELECT i.*,g.state->>'zh'='true' AS zh FROM interactions i LEFT JOIN games g ON i.game=g.id WHERE i.id=$1 AND (i.game IS NULL OR (g.guild=$2 AND g.channel=$3))",
					[a.id, a.guild, a.channel],
				)
			).rows[0];
			if (dup) {
				await c.query("COMMIT");
				if (dup.actor !== a.user || dup.kind !== a.op)
					return { view: "conflict", duplicate: true };
				// A delayed retry must not mint new controls for an older confirmation.
				if (
					(dup.game ?? undefined) !== previous?.id ||
					dup.revision !== (previous?.rev ?? null)
				) {
					return {
						view: dup.outcome,
						duplicate: true,
						receipt: { revision: dup.revision, zh: dup.zh },
					};
				}
				return { game: previous, view: dup.outcome, duplicate: true };
			}
			const outcome = decide(previous, a, this.random);
			if (
				a.op === "start" &&
				outcome.view === "ok" &&
				(!verified || verified !== previous?.board)
			) {
				outcome.game = previous;
				outcome.view = verified === "pending" ? "retryStart" : "repair";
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
	async publish(
		game: Game,
		a: Action,
		transport: Transport,
		catchUp = true,
	): Promise<string | undefined> {
		const lease = randomUUID();
		const canCreate =
			a.op === "table" || a.op === "create" || a.op === "rematch";
		const { rows } = await this.pool.query(
			`UPDATE games SET lease=$2,until_at=now()+interval '30 seconds',dirty=true
 WHERE id=$1 AND (board IS NOT NULL OR ($4 AND (state->>'host'=$5 OR state->'seats' @> jsonb_build_array(jsonb_build_object('id',$5::text)))))
 AND (dirty OR $3) AND (until_at IS NULL OR until_at<now()) RETURNING state,board`,
			[game.id, lease, a.op === "table", canCreate, a.user],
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
		const participant =
			g.host === a.user || g.seats.some((p) => p.id === a.user);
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
				if (!canCreate || !participant) throw new DeliveryError("missing");
				g.board = await transport.board(g);
				// Discord may return an older message for a retried nonce. Save its ID even
				// if the corrective edit fails, and only mark a confirmed revision clean.
				const saved = await this.pool.query(
					"UPDATE games SET board=$3 WHERE id=$1 AND lease=$2 RETURNING state,board",
					[g.id, lease, g.board],
				);
				const latest = read(saved.rows[0]);
				if (!latest) return "pending";
				await transport.board(latest);
				g.rev = latest.rev;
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
			if (!result.rows[0].dirty) return;
			// A newer move committed while Discord was editing the board. Its
			// publisher may have already exited because we held the lease.
			return catchUp ? this.publish(game, a, transport, false) : "pending";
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
