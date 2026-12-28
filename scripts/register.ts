const descriptions = {
	create: ["Open a lobby", "建立大廳"],
	join: ["Join this lobby", "加入大廳"],
	start: ["Deal the cards", "發牌開局"],
	hand: ["See your private hand", "查看自己的手牌"],
	table: ["Refresh or restore the board", "更新或復原牌桌"],
	rules: ["Learn the rules", "遊戲規則"],
	history: ["Read public moves", "查看出牌紀錄"],
	leave: ["Leave or confirm forfeit", "離開或確認棄權"],
	cancel: ["Confirm ending the game", "確認取消遊戲"],
	rematch: ["Open a new lobby", "再開一局"],
};
const command = {
	name: "99",
	type: 1,
	description: "Play 99 with friends",
	description_localizations: { "zh-TW": "與朋友玩九十九" },
	options: Object.entries(descriptions).map(([name, [description, zh]]) => ({
		type: 1,
		name,
		description,
		description_localizations: { "zh-TW": zh },
		...(name === "create"
			? {
					options: [
						{
							type: 3,
							name: "language",
							description: "Table language",
							description_localizations: { "zh-TW": "牌桌語言" },
							choices: [
								{ name: "English", value: "en" },
								{ name: "繁體中文", value: "zh-TW" },
							],
						},
					],
				}
			: {}),
	})),
};
const {
	DISCORD_APPLICATION_ID: app,
	DISCORD_TEST_GUILD_ID: guild,
	DISCORD_BOT_TOKEN: bot,
} = process.env;
if (process.argv.includes("--dry-run"))
	console.log(JSON.stringify(command, null, 2));
else if (!app || !guild || !bot || !/^\d+$/.test(app) || !/^\d+$/.test(guild)) {
	console.error(
		"Set DISCORD_APPLICATION_ID, DISCORD_TEST_GUILD_ID and DISCORD_BOT_TOKEN",
	);
	process.exitCode = 1;
} else {
	try {
		const response = await fetch(
			`https://discord.com/api/v10/applications/${app}/guilds/${guild}/commands`,
			{
				method: "POST",
				headers: {
					Authorization: `Bot ${bot}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify(command),
			},
		);
		if (!response.ok) {
			console.error("Registration failed", response.status);
			process.exitCode = 1;
		} else console.log("Registered /99 in the configured guild");
	} catch {
		console.error("Discord unavailable");
		process.exitCode = 1;
	}
}

export {};
