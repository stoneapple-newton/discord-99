import { database } from "../src/storage.js";
import { applyMigrations } from "./migrations.js";

try {
	const pool = database(process.env.DATABASE_URL);
	try {
		await applyMigrations(pool);
		console.log("Migrations applied");
	} finally {
		await pool.end();
	}
} catch {
	console.error(
		"Migration failed. Check DATABASE_URL, TLS and schema privileges.",
	);
	process.exitCode = 1;
}
