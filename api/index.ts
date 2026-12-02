import { auth, baseURL, providers } from "./_lib/auth.js";
import { handleData } from "./_lib/data.js";

/**
 * The whole Peckless API is one function: sign in under /api/auth and the
 * typist's own data under /api/data. Typing itself never calls it.
 */
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export async function route(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname.replace(/\/+$/, "");

  if (path.startsWith("/api/auth")) return auth.handler(request);
  if (path === "/api/health") return json({ ok: true, providers });

  if (path === "/api/data" || path.startsWith("/api/data/")) {
    // Cookies are sent across sites on some requests, so writes must come
    // from the app's own origin.
    if (request.method !== "GET" && request.headers.get("origin") !== new URL(baseURL).origin) {
      return json({ error: "forbidden" }, 403);
    }
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) return json({ error: "sign in required" }, 401);
    return handleData(request, session.user.id, path.slice("/api/data".length + 1));
  }

  return json({ error: "not found" }, 404);
}

export { route as DELETE, route as GET, route as POST, route as PUT };
