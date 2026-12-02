import { createRealtime, rawSql } from "@neon/realtime/server";

/**
 * Live push. The browser may watch one tiny query: the versions of the
 * signed in typist's own documents. The query and the user id are sealed
 * here, so a client can subscribe to it but can not read or change it.
 * Without the two settings below the app simply syncs on focus instead.
 */
const secret = process.env.NEON_REALTIME_SECRET;
const url = process.env.NEON_REALTIME_URL;
/** A bad setting must never take sign in and sync down with it. */
function connect() {
  if (!secret) return null;
  try {
    return createRealtime({ secret, db: process.env.NEON_REALTIME_DB ?? "neondb" });
  } catch {
    console.error("live push is off: the realtime secret is not valid");
    return null;
  }
}
const realtime = connect();

/** Whether this deployment can offer live push at all. */
export const liveReady = realtime !== null && Boolean(url);

export async function sealVersions(
  userId: string,
): Promise<{ url: string; sealed: unknown } | null> {
  if (!realtime || !url) return null;
  const query = rawSql<{ kind: string; version: number }>(
    "SELECT kind, version FROM user_data WHERE user_id = $1",
    [userId],
  );
  return { url, sealed: await realtime.seal({ query }) };
}
