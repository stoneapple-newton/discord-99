import { DiscordSDK } from "@discord/embedded-app-sdk";
import { rank } from "./game.js";
import type { Move, Table } from "./table.js";
import { lang } from "./ui.js";

const get = (selector: string) =>
	document.querySelector(selector) as HTMLElement;
const controls = get("#controls"),
	hand = get("#hand"),
	notice = get("#notice"),
	dialog = get("dialog") as HTMLDialogElement;
let game: Table | undefined,
	selection = "",
	busy = false,
	offline = false;
const tr = (en: string, zh: string) => (game?.zh ? zh : en);
function button(
	parent: HTMLElement,
	label: string,
	click: () => void,
	style = "",
) {
	const b = document.createElement("button");
	b.textContent = label;
	b.onclick = click;
	b.className = style;
	parent.append(b);
	return b;
}
function face(card: string) {
	return `<div>${rank(card)}</div><i>${card.slice(-1)}</i>`;
}
const color = (card: string) => (/[♥♦]/.test(card) ? " red" : "");
function render(g: Table) {
	const t = lang(g),
		lobby = g.phase === "LOBBY",
		playing = g.phase === "ACTIVE",
		own = g.current === g.user;
	document.documentElement.lang = g.zh ? "zh-TW" : "en";
	const me = g.seats.find((s) => s.id === g.user);
	const name = (id: string) => {
		const i = g.seats.findIndex((s) => s.id === id);
		return id === "cpu"
			? "CPU"
			: (id === g.user ? `${tr("You", "你")} ` : "") +
					(i < 0 ? `…${id.slice(-4)}` : tr("Seat ", "座位 ") + (i + 1));
	};
	const last = g.history.findLast((e) => e.card)?.card;
	const seats = g.seats
		.map(
			(
				s,
			) => `<div class="seat ${s.id === g.current ? "current" : ""}">${s.id === g.host ? "♛ " : ""}${name(s.id)} ${s.id === "cpu" ? "" : `· …${s.id.slice(-4)}`}
 ${s.status !== "in" ? t(s.status) : playing && s.id !== g.user ? `<div class="backs">${'<div class="back"></div>'.repeat(s.count)}</div>` : ""}</div>`,
		)
		.join("");
	const headline = lobby
		? `${t("host")} · ${name(g.host)}`
		: playing
			? own
				? tr("Your turn", "輪到你")
				: `${t("next")} · ${name(g.current)}`
			: g.winner
				? `🏆 ${t("winner")} · ${name(g.winner)}`
				: t(g.phase);
	get("section").innerHTML = `<div class="seats">${seats}</div>
 <div class="center"><div class="back deck">99</div><div><small>${lobby ? t("LOBBY") : tr("Total", "總點數")}</small><strong>${lobby ? `${g.seats.length}/8` : g.total}</strong>
 <small>${lobby ? tr("Players", "玩家") : t(g.dir === 1 ? "cw" : "ccw")}</small></div>
 <div class="pile ${last ? `card${color(last)}` : "empty"}">${last ? face(last) : ""}</div></div><b>${headline}</b>`;
	const nav = get("nav"),
		foot = get("footer");
	for (const area of [nav, foot, hand, controls]) area.replaceChildren();
	function show(title: string, text: string) {
		get("h2").textContent = title;
		get("article").textContent = text;
		dialog.showModal();
	}
	button(nav, t("rules"), () => show(t("rules"), t("guide")));
	button(nav, t("history"), () =>
		show(
			t("history"),
			g.history
				.map(
					(e) =>
						`${name(e.actor)} · ${e.card ? `${e.card} ${e.choice && rank(e.card) === "5" ? `${name(e.choice)} ` : ""}${e.old} → ${e.total}` : t(e.kind === "cancelled" ? "CANCELLED" : e.kind)}`,
				)
				.reverse()
				.join("\n") || "—",
		),
	);
	foot.textContent = `${t(g.phase)} · ${t("turn")} ${g.turn}`;
	const act = (label: string, op: Move["op"]) =>
		button(controls, label, () => send({ op }), "primary");
	if (lobby) {
		if (g.host === g.user)
			act(t(g.seats.length === 1 ? "solo" : "start"), "start");
		else if (!me && g.seats.length < 8) act(t("join"), "join");
		else
			controls.textContent = me
				? tr("Waiting for the host", "等待房主開始")
				: t("full");
	} else if (!playing) {
		if (me || (!g.seats.length && g.host === g.user))
			act(t("rematch"), "rematch");
	} else {
		controls.textContent = own
			? tr("Choose a card to preview", "選牌預覽")
			: me
				? t(me.status)
				: tr("Watching", "觀戰中");
		for (const [index, { card, moves }] of g.hand.entries()) {
			const r = rank(card),
				hint =
					(
						{
							"4": t("4"),
							"5": t("5"),
							J: t("J"),
							A: "+1",
							K: "=99",
							Q: "±20",
							"10": "±10",
						} as Record<string, string>
					)[r] ?? `+${r}`;
			const b = button(
				hand,
				card,
				() => {
					selection = selection === card ? "" : card;
					render(g);
					(
						controls.querySelector("button") ??
						hand.querySelectorAll("button")[index]
					)?.focus();
				},
				`card${color(card)}`,
			);
			b.innerHTML = `${face(card)}<span>${hint}</span>`;
			b.disabled = !moves.length;
			if (own && b.disabled) b.classList.add("blocked");
			if (selection === card) {
				b.classList.add("selected");
				controls.replaceChildren();
				for (const { choice, total } of moves) {
					const label =
						r === "5"
							? name(choice ?? "")
							: choice
								? choice + (r === "Q" ? 20 : 10)
								: tr("Play", "出牌");
					button(
						controls,
						`${label} → ${total}`,
						() => send({ op: "play", card, choice }),
						"primary",
					);
				}
				button(controls, t("back"), () => {
					selection = "";
					render(g);
					hand.querySelectorAll("button")[index].focus();
				});
			}
		}
	}
	if ((playing || lobby) && me?.status === "in")
		button(foot, t("leave"), () => {
			show(
				t("leave"),
				playing ? t("confirmLeave") : tr("Leave this lobby?", "離開大廳？"),
			);
			button(
				get("article"),
				t(playing ? "forfeit" : "leave"),
				() => {
					dialog.close();
					send({ op: playing ? "forfeit" : "leave" });
				},
				"primary",
			);
		});
}
let polling = false;
let expired = false;
let generation = 0;
let channel: string | null = null;
let session = "";
function promptForCode() {
	notice.textContent =
		"In channel chat, select Game code on the 99 board (or Rules → Game code). Paste the private code below. 請在頻道點選「遊戲驗證碼」或「規則 → 遊戲驗證碼」，再貼到下方。";
	const input = document.createElement("input");
	input.type = "password";
	input.autocomplete = "off";
	input.placeholder = "Game code · 遊戲驗證碼";
	input.setAttribute("aria-label", input.placeholder);
	controls.append(input);
	const submit = button(
		controls,
		"Connect · 連線",
		async () => {
			if (submit.disabled) return;
			const code = input.value.trim().toLowerCase();
			if (!/^[a-f0-9]{16}$/.test(code)) {
				notice.textContent =
					"Paste all 16 characters. 請貼上完整的 16 位驗證碼。";
				return;
			}
			submit.disabled = true;
			try {
				const response = await fetch("/api/activity", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ op: "pair", channel, code }),
					signal: AbortSignal.timeout(15000),
				});
				if (!response.ok) {
					notice.textContent =
						"Request a new Game code in this channel. 請在此頻道重新取得驗證碼。";
					return;
				}
				session = (await response.json()).session;
				input.value = "";
				controls.replaceChildren();
				expired = false;
				notice.textContent = "Connecting… 連線中…";
				await poll();
			} catch {
				notice.textContent = "Unable to connect. Try again. 無法連線，請重試。";
			} finally {
				submit.disabled = false;
			}
		},
		"primary",
	);
	input.onkeydown = (e) => {
		if (e.key === "Enter") submit.click();
	};
}
function clearTable() {
	game = undefined;
	selection = "";
	dialog.close();
	for (const area of [
		get("section"),
		get("footer"),
		get("nav"),
		get("article"),
		hand,
		controls,
	])
		area.replaceChildren();
}
async function sync(move?: Move) {
	const snapshot = game,
		started = generation;
	const body = move
		? {
				...move,
				game: snapshot?.id,
				rev: snapshot?.rev,
				request: crypto.randomUUID(),
			}
		: { op: "read" };
	const res = await fetch("/api/activity", {
		credentials: "include",
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			...(session ? { "X-Game-Session": session } : {}),
		},
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(35000),
	});
	if (started !== generation) return;
	if (res.status === 401) {
		const reason = (await res.json().catch(() => null))?.reason;
		throw new Error("401", { cause: reason });
	}
	if (!res.ok) throw Error(String(res.status));
	const data = await res.json();
	if (started !== generation) return;
	const next: Table | null = data.table;
	if (!next) {
		clearTable();
		notice.textContent =
			"Use /99 create in this channel. 請在此頻道輸入 /99 create。";
		return;
	}
	if (move || offline || next.id !== game?.id || next.rev !== game.rev) {
		// Keep rules and history readable while another player moves.
		if (next.id !== game?.id || get("article").querySelector("button"))
			dialog.close();
		selection = "";
		game = next;
		offline = false;
		notice.textContent = data.notice ? lang(next)(data.notice) : "";
		render(next);
	}
}
function failed(error: unknown) {
	offline = true;
	expired = error instanceof Error && error.message === "401";
	notice.textContent = expired
		? tr(
				"Reopen the game in Discord. Check proxy authentication.",
				"請在 Discord 重新開啟，並確認代理驗證。",
			)
		: tr(
				"Connection interrupted. Checking the table…",
				"連線中斷，正在更新牌桌…",
			);
	if (expired) {
		clearTable();
		session = "";
		if (
			channel &&
			error instanceof Error &&
			(error.cause === "missing-payload" || error.cause === "expired")
		) {
			promptForCode();
			return;
		}
		if (error instanceof Error && typeof error.cause === "string")
			notice.textContent += ` (${error.cause})`;
	}
}
async function send(move: Move) {
	if (busy || offline) return;
	generation++;
	busy = true;
	get("main").inert = true;
	notice.textContent = tr("Updating…", "更新中…");
	try {
		await sync(move);
	} catch (e) {
		failed(e);
	} finally {
		busy = false;
		get("main").inert = false;
	}
}
async function poll() {
	if (expired || polling || busy || document.hidden) return;
	const started = generation;
	polling = true;
	try {
		await sync();
	} catch (e) {
		if (started === generation) failed(e);
	} finally {
		polling = false;
	}
}
async function boot() {
	if (location.hostname !== "127.0.0.1") {
		const sdk = new DiscordSDK(location.hostname.split(".")[0]);
		await sdk.ready();
		channel = sdk.channelId;
	}
	await poll();
	setInterval(poll, 2500);
	document.addEventListener("visibilitychange", poll);
}
boot().catch(() => {
	notice.textContent = "Open inside Discord. 請從 Discord 開啟遊戲。";
});
