import { spawnSync } from "node:child_process";
import { randomInt, randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const password = randomUUID(),
	port = randomInt(20000, 50000);
const pg = new EmbeddedPostgres({
	databaseDir: await mkdtemp(join(tmpdir(), "game99-")),
	password,
	user: "postgres",
	port,
	authMethod: "scram-sha-256",
	persistent: false,
	autoRehydrateSymlinks: true,
	postgresFlags: ["-h", "127.0.0.1"],
	onLog: () => {},
	onError: () => {},
});
try {
	await pg.initialise();
	await pg.start();
	await pg.createDatabase("game99_test");
	const result = spawnSync("npm", ["run", "test:integration"], {
		stdio: "inherit",
		env: {
			...process.env,
			DATABASE_URL: "",
			TEST_DATABASE_URL: `postgresql://postgres:${password}@127.0.0.1:${port}/game99_test`,
		},
	});
	process.exitCode = result.status ?? 1;
} finally {
	await pg.stop();
}
