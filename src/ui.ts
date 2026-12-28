import type { Outcome } from "./flow.js";
import {
	type Action,
	active,
	CPU,
	deck,
	type Game,
	legal,
	options,
	rank,
} from "./game.js";

const copy: Record<string, [string, string]> = {
	LOBBY: ["Lobby", "等待加入"],
	ACTIVE: ["Playing", "進行中"],
	CANCELLED: ["Cancelled", "已取消"],
	FINISHED: ["Finished", "已結束"],
	join: ["Join", "加入"],
	leave: ["Leave", "離開"],
	start: ["Start", "開始"],
	rules: ["Rules", "規則"],
	cancel: ["Cancel game", "取消遊戲"],
	table: ["Refresh table", "更新牌桌"],
	hand: ["My hand", "我的手牌"],
	history: ["History", "紀錄"],
	rematch: ["Rematch", "再開一局"],
	back: ["Back", "返回"],
	forfeit: ["Forfeit", "確認棄權"],
	cancelled: ["Cancel game", "確認取消遊戲"],
	in: ["Active", "在場"],
	out: ["Eliminated · no legal move", "淘汰 · 無牌可出"],
	left: ["Forfeited", "已棄權"],
	empty: ["Lobby empty", "無人留在大廳"],
	winner: ["Winner", "勝出"],
	host: ["Host", "房主"],
	next: ["Up next", "輪到"],
	turn: ["Turn", "回合"],
	last: ["Last play", "上次出牌"],
	recent: ["Recent", "近期紀錄"],
	cw: ["↻ Clockwise", "↻ 順時針"],
	ccw: ["↺ Counterclockwise", "↺ 逆時針"],
	management: [
		"Host or moderator · /99 cancel",
		"房主或頻道管理員可用 /99 cancel",
	],
	staleTable: [
		"The table changed. Open the current board and try again.",
		"牌桌已更新，請開啟目前的牌桌再試一次。",
	],
	noBoard: [
		"A game already exists. A participant can restore the board with /99 table.",
		"已有遊戲。請由玩家用 /99 table 復原牌桌。",
	],
	chooseAgain: [
		"The game changed. Choose again from the updated options.",
		"遊戲已更新，請從新選項中重新選擇。",
	],
	newLobby: [
		"Rematch opens a new lobby. Everyone else must join again.",
		"再開一局會建立新大廳，其他玩家須重新加入。",
	],
	"4": ["Reverse", "反轉"],
	"5": ["Choose", "指定"],
	J: ["Pass", "過牌"],
	target: ["Choose the next seat", "指定下一位玩家"],
	warning: [
		"Red warns of risk. You can still play at 99.",
		"紅色僅為警示，99 點仍可出牌。",
	],
	hint: [
		"Stay at 0–99. Draw one after playing. If you can't play, you're out.",
		"保持 0–99 點。出牌後補一張，無牌可出即淘汰。",
	],
	guide: [
		"1–8 players · Solo: you go first against the computer.\nFive cards each · Start at 0. Multiplayer starts with a random player, clockwise.\nA = 1. Add A, 2, 3, 6, 7, 8 or 9.\n4 reverses then advances (even with two, the opponent plays). 5 chooses another active player once. J passes. These three keep the total.\n10 ±10 · Q ±20 · K sets 99 even at 99.\nPlay one, draw one. Stay within 0–99. With no legal play on your turn you're out. Keep the total and continue until one survivor wins. Leaving during play forfeits your seat.",
		"1–8 人，單人對戰電腦時由你先出。每人五張。從 0 點開始，多人局隨機一人先出，順時針輪流。\nA 算 1。A、2、3、6、7、8、9 加牌面點數。\n4 反轉後換下一位（兩人時仍換對手）。5 指定另一位在場玩家接著出一次，不改方向。J 過牌，換下一位。這三種牌不改點數。\n10 加減 10，Q 加減 20，K 設為 99（已達 99 也可）。\n出一張補一張，限 0–99 點。輪到時無牌可出即淘汰，點數不歸零。最後一人勝出。中途離開視為棄權。",
	],
	stale: [
		"The game has changed. Refresh your hand.",
		"遊戲已更新，請重新整理手牌。",
	],
	invalid: ["Invalid play. Refresh your hand.", "出牌無效，請更新手牌。"],
	denied: [
		"You can't do that in this seat or turn.",
		"你的身分或回合無法執行此操作。",
	],
	conflict: [
		"Use the current board. If the message is missing, a participant can restore it with /99 table.",
		"請使用目前的牌桌。若訊息已刪除，請由玩家用 /99 table 復原。",
	],
	superseded: [
		"The game changed. Use the current board or ask a participant to restore it with /99 table.",
		"遊戲已更新。請使用目前的牌桌，或由玩家用 /99 table 復原。",
	],
	ended: ["Game ended.", "遊戲已結束。"],
	missing: ["No game here. Use /99 create.", "這裡沒有遊戲，請用 /99 create。"],
	solo: ["Play vs CPU", "與電腦對戰"],
	full: ["Lobby full or closed.", "人數已滿或已開局。"],
	repair: [
		"Board unavailable. A participant can check View Channel, Send Messages and Read Message History, then use /99 table.",
		"牌桌無法更新。請檢查查看頻道、傳送訊息及讀取歷史訊息權限，再由玩家使用 /99 table。",
	],
	retryStart: [
		"Could not verify the table. Try Start again later.",
		"暫時無法確認牌桌，請稍後再按開始。",
	],
	pick: ["Card selected", "已選牌"],
	repick: ["Select again", "請重新選牌"],
	pending: [
		"Board update pending. Retry /99 table later.",
		"牌桌更新中，稍後請用 /99 table。",
	],
	ok: ["Done", "完成"],
	played: ["Card played", "已出牌"],
	link: ["Open table", "查看牌桌"],
	confirmLeave: [
		"Forfeit your seat and return all cards? You cannot rejoin.",
		"確定棄權並交回手牌？本局無法再加入。",
	],
	confirmCancel: [
		"End this game for everyone without a winner?",
		"確定結束本局？將無人勝出。",
	],
	wait: ["Wait for your turn and refresh.", "請等到你的回合再更新。"],
	duplicate: ["Already processed", "已處理"],
	again: [
		"Outcome uncertain. Check /99 table and /99 hand before retrying.",
		"結果未確認，請先用 /99 table 及 /99 hand 查詢。",
	],
};
export const lang = (g?: Pick<Game, "zh">) => (k: string) =>
	copy[k]?.[g?.zh ? 1 : 0] ?? k;
const user = (id: string) => (id === CPU ? "🤖 CPU" : `<@${id}>`);
const row = (...components: object[]) => ({ type: 1, components });
const key = (g: Game, op: string) => [g.id, g.rev, op].join(":");
function btn(
	g: Game,
	op: string,
	label = lang(g)(op),
	disabled = false,
	style = 2,
) {
	return { type: 2, label, custom_id: key(g, op), disabled, style };
}
export function panel(content: string, rows: object[] = [], color = 0x29996b) {
	return {
		flags: 32768,
		allowed_mentions: { parse: [] },
		components: [
			{
				type: 17,
				accent_color: color,
				components: [{ type: 10, content }, ...rows],
			},
		],
	};
}
function event(g: Game, e: Game["events"][number]) {
	return (
		user(e.actor) +
		" · " +
		(e.card
			? [
					e.card,
					e.choice === "+" || e.choice === "-"
						? e.choice + (rank(e.card) === "Q" ? 20 : 10)
						: e.choice
							? user(e.choice)
							: "",
					`${e.old} → ${e.total}`,
				].join(" ")
			: lang(g)(e.kind === "cancelled" ? "CANCELLED" : e.kind))
	);
}
const title = (g: Game) =>
	`**99 · 九十九**  ·  ${lang(g)(g.phase)}  ·  #${g.id.slice(-6)}`;
function turn(g: Game) {
	const t = lang(g);
	return (
		"## " +
		g.total +
		" / 99\n" +
		(g.current ? `${t("next")} ${user(g.current)} · ` : "") +
		t(g.dir === 1 ? "cw" : "ccw") +
		" · " +
		t("turn") +
		" " +
		g.turn
	);
}
export function board(g: Game) {
	const t = lang(g),
		waiting = g.phase === "LOBBY",
		playing = g.phase === "ACTIVE";
	const last = g.events.findLast((e) => e.kind === "play");
	const lines = [
		title(g),
		`${t("host")} ${user(g.host)} · ${g.zh ? "繁體中文" : "English"}`,
		waiting ? `${g.seats.length} / 8 · ${t("hint")}` : turn(g),
	];
	if (playing) lines.push(`-# ${t("management")}`);
	if (!playing && !waiting) lines.push(t("newLobby"));
	if (g.total >= 90) lines.push(t("warning"));
	if (g.winner) lines.push(`## 🏆 ${t("winner")} ${user(g.winner)}`);
	lines.push(
		...g.seats.map(
			(s, i) =>
				(s.id === g.current ? "▶ " : "") +
				(i + 1) +
				" · " +
				user(s.id) +
				(waiting ? "" : ` · ${t(s.status)} [${s.hand.length}]`),
		),
	);
	if (last) lines.push(`${t("last")} · ${event(g, last)}`);
	if (!waiting)
		lines.push(
			`**${t("recent")}**`,
			...g.events
				.slice(-3)
				.reverse()
				.map((e) => event(g, e)),
		);
	const ops = waiting
		? ["join", "leave", "start", "rules", "cancel"]
		: playing
			? ["hand", "table", "rules", "history", "leave"]
			: ["history", "rules", "rematch"];
	const buttons = ops.map((op) =>
		btn(
			g,
			op,
			t(op === "start" && g.seats.length === 1 ? "solo" : op),
			false,
			["join", "hand", "rematch"].includes(op) ? 1 : op === "start" ? 3 : 2,
		),
	);
	const rows = [row(...buttons.slice(0, 3))];
	if (process.env.DISCORD_ACTIVITY === "true")
		rows.unshift(
			row(
				btn(g, "activity", g.zh ? "開啟遊戲" : "Open Game", false, 1),
				btn(g, "code", g.zh ? "遊戲驗證碼" : "Game code"),
			),
		);
	if (buttons.length > 3) rows.push(row(...buttons.slice(3)));
	return panel(
		lines.join("\n"),
		rows,
		g.total >= 90 ? 0xcc4141 : g.total >= 70 ? 0xe89c26 : undefined,
	);
}
export function reply(
	{ game: g, view: v, duplicate, receipt }: Outcome,
	a: Action,
	error?: string,
) {
	const t = lang(g ?? receipt);
	if (receipt)
		return panel(
			[
				t("duplicate"),

				t(v),
				receipt.revision === null ? "" : `#${receipt.revision}`,
			].join(" · "),
		);
	if (!g) return panel(t(v === "rules" ? "guide" : v));
	const lines = [title(g)],
		rows: object[] = [];
	const p = active(g).find((s) => s.id === a.user);
	if (duplicate) lines.push(t("duplicate"));
	if (v === "rules") {
		lines.push(t("guide"));
		if (process.env.DISCORD_ACTIVITY === "true")
			rows.push(row(btn(g, "code", g.zh ? "遊戲驗證碼" : "Game code")));
	} else if (v === "history") {
		const pages = Math.max(1, Math.ceil(g.events.length / 8)),
			page = Math.min(pages - 1, Number(a.choice) >>> 0);
		lines.push(
			`${t("history")} · ${page + 1}/${pages}`,
			...g.events
				.slice()
				.reverse()
				.slice(page * 8, page * 8 + 8)
				.map((e) => event(g, e)),
		);
		if (pages > 1)
			rows.push(
				row(
					btn(g, `history::${Math.max(0, page - 1)}`, "◀", !page),
					btn(g, `history::${page + 1}`, "▶", page === pages - 1),
				),
			);
	} else if (v === "leave" || v === "cancel") {
		lines.push(t(v === "leave" ? "confirmLeave" : "confirmCancel"));
		rows.push(
			row(
				btn(g, v === "leave" ? "forfeit" : "cancelled", undefined, false, 4),
				btn(g, "back"),
			),
		);
	} else if (
		(v === "pick" || v === "repick") &&
		a.card &&
		p?.hand.includes(a.card) &&
		g.current === a.user
	) {
		if (v === "repick") lines.push(t("chooseAgain"));
		const c = a.card;
		lines.push(turn(g), `**${c}**`);
		if (rank(c) === "5") {
			lines.push(
				...g.seats.flatMap((s, i) =>
					s.status === "in" && s !== p ? [`#${i + 1} ${user(s.id)}`] : [],
				),
			);
			rows.push(
				row({
					type: 3,
					custom_id: key(g, `play:${c}`),
					placeholder: t("target"),
					options: active(g)
						.filter((s) => s !== p)
						.map((s) => ({
							label: `#${g.seats.indexOf(s) + 1}`,
							value: s.id,
						})),
				}),
			);
		} else
			rows.push(
				row(
					...options(g, c).map((o) =>
						btn(
							g,
							`play:${c}:${o.choice}`,
							`${o.choice + (rank(c) === "Q" ? "20" : "10")} → ${o.total}`,
							o.total < 0 || o.total > 99,
							1,
						),
					),
				),
			);
		rows.push(row(btn(g, "hand", t("back"))));
	} else if ((v === "hand" || v === "played") && p && g.phase === "ACTIVE") {
		lines.push(turn(g), t("hint"));
		if (v === "played") lines.push(`✓ ${t("played")}`);
		const wait = g.current !== p.id;
		if (wait) lines.push(t("wait"));
		const buttons = p.hand
			.slice()
			.sort((x, y) => deck.indexOf(x) - deck.indexOf(y))
			.map((c) => {
				const r = rank(c),
					effect =
						(
							{ A: "+1", K: "99", Q: "±20", "10": "±10" } as Record<
								string,
								string
							>
						)[r] ?? (copy[r] ? t(r) : `+${r}`);
				return btn(
					g,
					`pick:${c}`,
					`${c} ${effect}`,
					wait || !legal(g, c).length,
					1,
				);
			});
		rows.push(
			row(...buttons.slice(0, 3)),
			row(...buttons.slice(3)),
			row(btn(g, "hand", `↻ ${t("hand")}`)),
		);
	} else {
		if (v === "conflict" && a.game) lines.push(t("superseded"));
		else if (v === "conflict" && !g.board) lines.push(t("noBoard"));
		else if (v === "stale" && !["pick", "play"].includes(a.op))
			lines.push(t("staleTable"));
		else lines.push(t(v === "back" ? "ok" : v));
		if ((v === "hand" || v === "played") && !p)
			lines.push(t(g.seats.find((s) => s.id === a.user)?.status ?? "denied"));
		if (g.winner) lines.push(`${t("winner")} ${user(g.winner)}`);
		if (p && g.phase === "ACTIVE") rows.push(row(btn(g, "hand")));
	}
	if (error) lines.push(t(error));
	if (g.board)
		lines.push(
			"[↗ " +
				t("link") +
				"](https://discord.com/channels/" +
				g.guild +
				"/" +
				g.channel +
				"/" +
				g.board +
				")",
		);
	return panel(lines.join("\n"), rows);
}
