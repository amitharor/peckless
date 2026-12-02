import pg from "pg";

/**
 * One small pool per function instance. The connection string is Neon's
 * pooled endpoint, so many instances share a few real connections.
 */
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 3,
  idleTimeoutMillis: 10_000,
});
