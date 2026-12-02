import { pool } from "./db.js";

/**
 * A signed in typist's practice data: one JSON document per kind.
 *
 * Writes carry the version they were based on. A write based on a stale
 * version is refused with the current document, so the client can merge
 * and try again. Two devices can never silently overwrite each other.
 */
export const KINDS = ["skills", "history", "learn"] as const;
export type Kind = (typeof KINDS)[number];

const MAX_BODY_BYTES = 256_000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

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

  if (request.method === "DELETE" && rest === "") {
    await pool.query("delete from user_data where user_id = $1", [userId]);
    return json({ ok: true });
  }

  if (request.method === "PUT" && (KINDS as ReadonlyArray<string>).includes(rest)) {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json({ error: "too large" }, 413);
    let body: { data?: unknown; baseVersion?: unknown };
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: "invalid json" }, 400);
    }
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
       returning version`,
      [userId, rest, JSON.stringify(body.data), baseVersion],
    );
    const version = written.rows[0]?.version;
    if (version !== undefined) return json({ version });
    const current = (await readAll(userId))[rest];
    return json({ error: "stale", current }, 409);
  }

  return json({ error: "not found" }, 404);
}
