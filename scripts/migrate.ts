import { readFile } from "node:fs/promises";
import { database } from "../src/storage.js";

try {
	const pool = database(process.env.DATABASE_URL);
	try {
		await pool.query(await readFile("migrations/001.sql", "utf8"));
		console.log("Migration 001 applied");
	} finally {
		await pool.end();
	}
} catch {
	console.error(
		"Migration failed. Check DATABASE_URL, TLS and schema privileges.",
	);
	process.exitCode = 1;
}
