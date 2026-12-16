import { averageModels } from "../../packages/core/src/index.js";
import { pool } from "./db.js";

/**
 * GET /api/prior: what typists in general look like, for new typists'
 * models to start from. It is the mean of the models of typists who chose
 * to share in Account, and only once there are enough of them that no one
 * model can be read back out. It holds weights only: no runs, no text, no
 * ids. Kept for an hour, since it moves slowly.
 */
const HOUR = 3_600_000;
let cached: { at: number; body: string } | null = null;

export async function handlePrior(): Promise<Response> {
  if (!cached || Date.now() - cached.at > HOUR) {
    // Each stored model is checked before it counts (averageModels, readModel).
    const result = await pool.query<{ data: unknown }>(
      `select m.data from user_data m
       join user_data s on s.user_id = m.user_id and s.kind = 'settings'
       where m.kind = 'model' and (s.data ->> 'shareModel') = 'true'
       limit 1000`,
    );
    cached = {
      at: Date.now(),
      body: JSON.stringify({ prior: averageModels(result.rows.map((row) => row.data)) }),
    };
  }
  return new Response(cached.body, {
    headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" },
  });
}
