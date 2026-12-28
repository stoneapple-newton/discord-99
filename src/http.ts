import { createPublicKey, verify } from "node:crypto";
import { z } from "zod";
import { descriptions } from "./commands.js";
import { type Action, CPU, deck, rank } from "./game.js";

const id = z.string().regex(/^\d{1,20}$/);
const base = z.object({ application_id: id.optional(), type: z.number() });
const request = base.extend({
	id,
	token: z.string().min(1),
	guild_id: id.optional(),
	channel_id: id.optional(),
	channel: z.object({ type: z.number(), id }).optional(),
	member: z
		.object({
			user: z.object({ id, bot: z.boolean().optional() }),
			permissions: id.optional(),
		})
		.optional(),
});
const command = z.object({
	name: z.literal("99"),
	type: z.literal(1),
	options: z.tuple([
		z.object({
			name: z.string().refine((name) => Object.hasOwn(descriptions, name)),
			type: z.literal(1),
			options: z
				.array(
					z.object({
						name: z.literal("language"),
						type: z.literal(3),
						value: z.enum(["en", "zh-TW"]),
					}),
				)
				.max(1)
				.optional(),
		}),
	]),
});
const component = z.object({
	custom_id: z.string().max(100),
	component_type: z.union([z.literal(2), z.literal(3)]),
	values: z.tuple([z.union([id, z.literal(CPU)])]).optional(),
});
const message = z.object({ id, flags: z.number().int() });
function parse(raw: unknown): Action | null {
	const x = request.parse(raw);
	if (
		!x.guild_id ||
		!x.channel_id ||
		x.channel?.type !== 0 ||
		x.channel.id !== x.channel_id ||
		!x.member ||
		x.member.user.bot
	)
		return null;
	const a: Action = {
		id: x.id,
		user: x.member.user.id,
		channel: x.channel_id,
		guild: x.guild_id,
		mod: !!(BigInt(x.member.permissions ?? 0) & 16n),
		op: "",
	};
	const data = z.object({ data: z.unknown() }).parse(raw).data;
	if (x.type === 2) {
		const [sub] = command.parse(data).options;
		return { ...a, op: sub.name, zh: sub.options?.[0]?.value === "zh-TW" };
	}
	if (x.type !== 3) throw Error();
	const m = message.parse(
		z.object({ message: z.unknown() }).parse(raw).message,
	);
	const d = component.parse(data);
	const [game, rev, op, card, choice, extra] = d.custom_id.split(":");
	const priv = !!(m.flags & 64);
	if (
		extra !== undefined ||
		!/^\d{1,10}$/.test(rev) ||
		!(
			priv
				? [
						"code",
						"hand",
						"pick",
						"play",
						"history",
						"forfeit",
						"cancelled",
						"back",
						"table",
					]
				: [
						"activity",
						"code",
						"join",
						"leave",
						"start",
						"rules",
						"cancel",
						"hand",
						"table",
						"history",
						"rematch",
					]
		).includes(op)
	)
		throw Error();
	// Accept only the shapes emitted by the hand, sign, target and history panels.
	if (card && !deck.includes(card)) throw Error();
	if (d.component_type === 3) {
		if (
			op !== "play" ||
			!card ||
			rank(card) !== "5" ||
			!d.values ||
			choice !== undefined
		)
			throw Error();
	} else {
		if (d.values) throw Error();
		if (op === "pick") {
			if (!card || choice !== undefined) throw Error();
		} else if (op === "play") {
			if (
				!card ||
				!["10", "Q"].includes(rank(card)) ||
				(choice !== "+" && choice !== "-")
			)
				throw Error();
		} else if (op === "history" && priv) {
			if (card !== "" || !choice || !/^\d{1,10}$/.test(choice)) throw Error();
		} else if (card !== undefined) throw Error();
	}
	return {
		...a,
		game: id.parse(game),
		rev: Number(rev),
		op,
		card: card || undefined,
		choice: d.values?.[0] ?? choice,
		message: priv ? undefined : m.id,
	};
}
export async function handle(
	req: Request,
	app: string,
	key: string,
	schedule: (a: Action, token: string) => void,
) {
	if (req.method !== "POST") return new Response(null, { status: 405 });
	const ts = req.headers.get("x-signature-timestamp") ?? "",
		sig = req.headers.get("x-signature-ed25519") ?? "";
	const bytes = Buffer.from(await req.arrayBuffer());
	if (
		!/^\d+$/.test(ts) ||
		Math.abs(Date.now() / 1000 - Number(ts)) > 300 ||
		!/^[a-f0-9]{128}$/i.test(sig) ||
		!verify(
			null,
			Buffer.concat([Buffer.from(ts), bytes]),
			createPublicKey({
				key: Buffer.from(`302a300506032b6570032100${key}`, "hex"),
				type: "spki",
				format: "der",
			}),
			Buffer.from(sig, "hex"),
		)
	)
		return new Response(null, { status: 401 });
	try {
		const raw = JSON.parse(bytes.toString());
		const b = base.parse(raw);
		if (b.application_id !== app && !(b.type === 1 && !b.application_id))
			throw Error();
		if (b.type === 1) return Response.json({ type: 1 });
		const a = parse(raw);
		if (!a)
			return Response.json({
				type: 4,
				data: {
					flags: 64,
					content:
						"Use a server text channel as a human player. 請使用伺服器文字頻道。",
					allowed_mentions: { parse: [] },
				},
			});
		if (a.op === "activity") {
			if (process.env.DISCORD_ACTIVITY === "true")
				return Response.json({ type: 12 });
			return Response.json({
				type: 4,
				data: { flags: 64, content: "Activity unavailable. 請使用訊息介面。" },
			});
		}
		schedule(a, raw.token);
		if (a.game && !a.message && a.op !== "code")
			return Response.json({ type: 6 });
		return Response.json({ type: 5, data: { flags: 64 } });
	} catch {
		return new Response(null, { status: 400 });
	}
}
