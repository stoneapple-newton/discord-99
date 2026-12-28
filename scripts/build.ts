import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

await build({
	entryPoints: ["src/client.ts"],
	bundle: true,
	minify: true,
	outfile: "public/table.js",
});
// Discord caches static assets for hours, even across production deployments.
const hash = createHash("sha256");
for (const file of ["public/table.js", "public/table.css"])
	hash.update(await readFile(file));
const template = await readFile("src/index.html", "utf8");
await writeFile(
	"public/index.html",
	template.replaceAll("VERSION", hash.digest("hex").slice(0, 16)),
);
