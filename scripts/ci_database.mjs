/**
 * Sets up the CI database without psql: creates the restricted app role and
 * applies db/*.sql in order, as the owner. The Playwright container has
 * Node but no Postgres client.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import pg from "pg";

const owner = process.env.OWNER_URL;
const password = process.env.APP_PASSWORD;
if (!owner || !password) throw new Error("OWNER_URL and APP_PASSWORD are required");

const dir = resolve(import.meta.dirname, "../db");
const client = new pg.Client({ connectionString: owner });
await client.connect();
try {
  await client.query(`create role peckless_app login password '${password.replaceAll("'", "''")}'`);
  for (const file of readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    await client.query(readFileSync(join(dir, file), "utf8"));
    console.log(`applied ${file}`);
  }
} finally {
  await client.end();
}
