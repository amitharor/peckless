import { pool } from "./db.js";

/**
 * The AI assistants a typist has connected, and a way to disconnect one.
 * Disconnecting removes the approval and every refresh token, so the
 * assistant can not renew. An access token it already holds expires within
 * 15 minutes.
 */
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export async function handleAssistants(
  request: Request,
  userId: string,
  clientId: string | null,
): Promise<Response> {
  if (request.method === "GET" && !clientId) {
    const result = await pool.query(
      `select c."clientId" as "clientId", coalesce(o."name", 'An AI assistant') as "name",
              c."createdAt" as "connectedAt"
       from "oauthConsent" c join "oauthClient" o on o."clientId" = c."clientId"
       where c."userId" = $1 order by c."createdAt" desc`,
      [userId],
    );
    return json({ assistants: result.rows });
  }
  if (request.method === "DELETE" && clientId) {
    const client = await pool.connect();
    try {
      await client.query("begin");
      const params = [userId, clientId];
      await client.query(
        `delete from "oauthConsent" where "userId" = $1 and "clientId" = $2`,
        params,
      );
      await client.query(
        `delete from "oauthAccessToken" where "userId" = $1 and "clientId" = $2`,
        params,
      );
      await client.query(
        `delete from "oauthRefreshToken" where "userId" = $1 and "clientId" = $2`,
        params,
      );
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
    return json({ ok: true });
  }
  return json({ error: "not found" }, 404);
}
