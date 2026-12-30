import { pool } from "./db.js";
import { queueStatsUpdate } from "./statsRepo.js";

/**
 * A signed in typist's practice data: one JSON document per kind.
 *
 * Writes carry the version they were based on. A write based on a stale
 * version is refused with the current document, so the client can merge
 * and try again. Two devices can never silently overwrite each other.
 */
export const KINDS = ["skills", "history", "learn", "settings", "model"] as const;
export type Kind = (typeof KINDS)[number];

const MAX_BODY_BYTES = 256_000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

function hasLearnCounters(data: unknown): boolean {
  if (!data || typeof data !== "object" || !("learnCountersV1" in data)) return false;
  const counters = data.learnCountersV1;
  return !!counters && typeof counters === "object" && !Array.isArray(counters);
}

interface Row {
  kind: Kind;
  data: unknown;
  version: number;
}

async function readAll(
  userId: string,
): Promise<Record<string, { data: unknown; version: number }>> {
  const result = await pool.query<Row>(
    "select kind, data, version from user_data where user_id = $1",
    [userId],
  );
  return Object.fromEntries(
    result.rows.map((row) => [row.kind, { data: row.data, version: row.version }]),
  );
}

export async function handleData(
  request: Request,
  userId: string,
  rest: string,
): Promise<Response> {
  if (request.method === "GET" && rest === "") return json(await readAll(userId));

  // Reset: progress and history go, the account and its passkeys stay.
  if (request.method === "DELETE" && rest === "") {
    await pool.query("delete from user_data where user_id = $1 and kind <> 'settings'", [userId]);
    await pool.query("delete from run where user_id = $1", [userId]);
    return json({ ok: true });
  }

  if (request.method === "PUT" && (KINDS as ReadonlyArray<string>).includes(rest)) {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
    let body: { data?: unknown; baseVersion?: unknown; learnFormat?: unknown };
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: "invalid json" }, 400);
    }
    if (!body || typeof body !== "object") return json({ error: "invalid json" }, 400);
    const baseVersion = Number(body.baseVersion);
    if (body.data === undefined || body.data === null || !Number.isInteger(baseVersion)) {
      return json({ error: "data and baseVersion are required" }, 400);
    }
    const written = await pool.query<{ version: number }>(
      `insert into user_data (user_id, kind, data, version)
       values ($1, $2, $3::jsonb, 1)
       on conflict (user_id, kind) do update
         set data = excluded.data, version = user_data.version + 1, updated_at = now()
         where user_data.version = $4
           and ($2 <> 'learn' or not (user_data.data ? 'learnCountersV1')
             or jsonb_typeof(excluded.data -> 'learnCountersV1') = 'object')
       returning version`,
      [userId, rest, JSON.stringify(body.data), baseVersion],
    );
    const version = written.rows[0]?.version;
    if (version !== undefined) return json({ version });
    const current = (await readAll(userId))[rest];
    if (
      rest === "learn" &&
      body.learnFormat !== 1 &&
      hasLearnCounters(current?.data) &&
      !hasLearnCounters(body.data)
    )
      return json({ error: "reload required to sync learning progress" }, 426);
    return json({ error: "stale", current }, 409);
  }

  return json({ error: "not found" }, 404);
}

const MODES = ["flow", "code", "drill", "learn"];
const MAX_RUNS_PER_REQUEST = 50;

/** Complete history: append finished runs, or read all of them back. */
export async function handleRuns(request: Request, userId: string): Promise<Response> {
  if (request.method === "GET") {
    const result = await pool.query(
      `select finished_at as "finishedAt", mode, summary from run
       where user_id = $1 order by finished_at`,
      [userId],
    );
    return json({ runs: result.rows });
  }
  if (request.method === "POST") {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
    let runs: unknown;
    try {
      runs = (JSON.parse(text) as { runs?: unknown }).runs;
    } catch {
      return json({ error: "invalid json" }, 400);
    }
    if (!Array.isArray(runs) || runs.length > MAX_RUNS_PER_REQUEST) {
      return json({ error: "runs must be a short list" }, 400);
    }
    let added = 0;
    for (const run of runs as { finishedAt?: unknown; mode?: unknown; summary?: unknown }[]) {
      const finishedAt = new Date(String(run.finishedAt));
      if (Number.isNaN(finishedAt.getTime()) || !MODES.includes(String(run.mode)) || !run.summary) {
        return json({ error: "invalid run" }, 400);
      }
      // Sending the same run twice is harmless.
      const saved = await pool.query(
        `insert into run (user_id, finished_at, mode, summary) values ($1, $2, $3, $4::jsonb)
         on conflict (user_id, finished_at) do nothing`,
        [userId, finishedAt.toISOString(), run.mode, JSON.stringify(run.summary)],
      );
      added += saved.rowCount ?? 0;
    }
    // Long term stats in a GitHub repository, if this account keeps them.
    if (added > 0) queueStatsUpdate(userId);
    return json({ ok: true });
  }
  return json({ error: "not found" }, 404);
}

/** Deletes the account and, through cascades, everything that belongs to it. */
export async function deleteAccount(userId: string): Promise<Response> {
  await pool.query('delete from "user" where id = $1', [userId]);
  return json({ ok: true });
}
