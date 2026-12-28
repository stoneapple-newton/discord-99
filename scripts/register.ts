import { descriptions } from "../src/commands.js";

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
