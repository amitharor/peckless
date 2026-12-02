// Fails CI when the JavaScript shipped on the first route exceeds the budget.
// Only scripts that index.html loads up front count; chunks fetched later,
// such as sign in and live push, do not delay the first keystroke.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const BUDGET_BYTES = 200 * 1024;
const dist = join("apps", "web", "dist");
const html = readFileSync(join(dist, "index.html"), "utf8");
const scripts = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map(
  (match) => match[1],
);
if (scripts.length === 0) {
  console.error("no entry script found in index.html");
  process.exit(1);
}

const total = scripts.reduce(
  (sum, file) => sum + gzipSync(readFileSync(join(dist, file))).length,
  0,
);
const kb = (total / 1024).toFixed(1);
console.log(`first route JS: ${kb} KB gzip (budget ${BUDGET_BYTES / 1024} KB)`);
if (total > BUDGET_BYTES) {
  console.error("bundle budget exceeded");
  process.exit(1);
}
