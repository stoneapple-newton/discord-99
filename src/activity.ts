import { createHash, createPublicKey, verify } from "node:crypto";
import { z } from "zod";
import type { Store, Transport } from "./flow.js";
import type { Action, Game } from "./game.js";
import type { Postgres } from "./storage.js";
import { operations, table } from "./table.js";

const id = z.string().regex(/^\d{1,20}$/);
const identity = z.object({
	application_id: id,
	user_id: id,
	channel_id: id,
	guild_id: id,
	created_at: z.int(),
	expires_at: z.int(),
});
class ProxyFailure extends Error {}
function authenticate(req: Request, app: string, key: string) {
	const bytes = Buffer.from(
		req.headers.get("x-discord-proxy-payload") ?? "",
		"base64",
	);
	const sig = Buffer.from(
		req.headers.get("x-signature-ed25519") ?? "",
		"base64",
	);
	if (!bytes.length) throw new ProxyFailure("missing-payload");
	if (!sig.length) throw new ProxyFailure("missing-signature");
	if (
		!verify(
			null,
			bytes,
			createPublicKey({
				key: Buffer.from(`302a300506032b6570032100${key}`, "hex"),
				format: "der",
				type: "spki",
			}),
			sig,
		)
	)
		throw new ProxyFailure("signature");
	const parsed = identity.safeParse(JSON.parse(bytes.toString()));
	if (!parsed.success)
		throw new ProxyFailure(`claim-${String(parsed.error.issues[0].path[0])}`);
	const p = parsed.data;
	const now = Math.floor(Date.now() / 1000);
	if (p.application_id !== app) throw new ProxyFailure("application");
	if (String(p.created_at) !== req.headers.get("x-signature-timestamp"))
		throw new ProxyFailure("timestamp");
	if (p.created_at > now + 30) throw new ProxyFailure("clock");
	if (p.expires_at <= now) throw new ProxyFailure("expired");
	return { user: p.user_id, guild: p.guild_id, channel: p.channel_id };
}

const move = z.strictObject({
	op: z.enum(operations),
	game: id,
	rev: z.int().positive(),
	request: z.uuid(),
	card: z.string().max(4).optional(),
	choice: z.string().max(20).optional(),
});
const body = z.union([z.strictObject({ op: z.literal("read") }), move]);
const json = (data: unknown, status = 200) =>
	Response.json(data, {
		status,
		headers: { "Cache-Control": "private, no-store" },
	});

export async function activity(
	req: Request,
	app: string,
	key: string,
	db: Pick<Store, "apply" | "publish"> &
		Partial<Pick<Postgres, "redeem" | "session">> & {
			latest(guild: string, channel: string): Promise<Game | undefined>;
		},
	discord: Transport,
) {
	if (
		req.method !== "POST" ||
		req.headers.get("content-type")?.split(";")[0] !== "application/json"
	)
		return json({}, 400);
	const input = await req.json().catch(() => null);
	const pairing = z
		.strictObject({
			op: z.literal("pair"),
			code: z.string().regex(/^[a-f0-9]{16}$/),
			channel: id,
		})
		.safeParse(input);
	if (pairing.success && db.redeem) {
		try {
			const session = await db.redeem(pairing.data.code, pairing.data.channel);
			return session ? json({ session }) : json({}, 401);
		} catch {
			return json({}, 503);
		}
	}
	let actor: ReturnType<typeof authenticate>;
	try {
		const token = req.headers.get("x-game-session");
		if (
			!req.headers.has("x-discord-proxy-payload") &&
			token &&
			/^[a-f0-9]{64}$/.test(token) &&
			db.session
		) {
			const verified = await db.session(token).catch(() => null);
			if (verified === null) return json({}, 503);
			if (!verified) throw new ProxyFailure("expired");
			actor = verified;
		} else actor = authenticate(req, app, key);
	} catch (error) {
		return json(
			{ reason: error instanceof ProxyFailure ? error.message : "invalid" },
			401,
		);
	}
	const parsed = body.safeParse(input);
	if (!parsed.success) return json({}, 400);
	const m = parsed.data;
	try {
		let notice: string | undefined;
		if (m.op !== "read") {
			// Rematches use the request ID as a game ID, also used as a Discord nonce.
			// Keep it decimal and outside the unsigned snowflake range.
			const hash = createHash("sha256")
				.update(JSON.stringify([actor, m.request]))
				.digest()
				.readBigUInt64BE();
			const a: Action = {
				...actor,
				id: String(20000000000000000000n + hash),
				op: m.op,
				rev: m.rev,
				game: m.game,
				card: m.card,
				choice: m.choice,
			};
			const result = await db.apply(a, discord);
			if (result.game && ["ok", "played"].includes(result.view)) {
				notice = await db
					.publish(result.game, a, discord)
					.catch(() => "pending");
			} else notice = result.duplicate ? "duplicate" : result.view;
		}
		const g = await db.latest(actor.guild, actor.channel);
		return json({ table: g ? table(g, actor.user) : null, notice });
	} catch {
		return json({}, 503);
	}
}
