// Fails CI when the JavaScript shipped on the first route exceeds the budget.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const BUDGET_BYTES = 200 * 1024;
const assetsDir = join("apps", "web", "dist", "assets");

const total = readdirSync(assetsDir)
  .filter((file) => file.endsWith(".js"))
  .reduce((sum, file) => sum + gzipSync(readFileSync(join(assetsDir, file))).length, 0);

const kb = (total / 1024).toFixed(1);
console.log(`first route JS: ${kb} KB gzip (budget ${BUDGET_BYTES / 1024} KB)`);
if (total > BUDGET_BYTES) {
  console.error("bundle budget exceeded");
  process.exit(1);
}
