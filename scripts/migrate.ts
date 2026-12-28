import { readFile } from "node:fs/promises";
import { database } from "../src/storage.js";

try {
	const pool = database(process.env.DATABASE_URL);
	try {
		for (const file of ["001", "002"])
			await pool.query(await readFile(`migrations/${file}.sql`, "utf8"));
		console.log("Migrations 001 and 002 applied");
	} finally {
		await pool.end();
	}
} catch {
	console.error(
		"Migration failed. Check DATABASE_URL, TLS and schema privileges.",
	);
	process.exitCode = 1;
}
