import { readFile } from "node:fs/promises";
import type { Pool } from "pg";

export async function applyMigrations(pool: Pool) {
	for (const file of ["001", "002", "003"])
		await pool.query(await readFile(`migrations/${file}.sql`, "utf8"));
}
