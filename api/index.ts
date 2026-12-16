import { handleAssistants } from "./_lib/assistants.js";
import { auth, baseURL, providers } from "./_lib/auth.js";
import { deleteAccount, handleData, handleRuns } from "./_lib/data.js";
import { liveReady, sealVersions } from "./_lib/live.js";
import { handleMcp } from "./_lib/mcp.js";
import { handlePrior } from "./_lib/prior.js";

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

  // OAuth discovery for connected assistants lives at the site root. Some
  // clients look for the server metadata without the issuer's path.
  if (
    path === "/.well-known/oauth-authorization-server" ||
    path === "/.well-known/openid-configuration"
  ) {
    return auth.handler(new Request(new URL(`/api/auth${path}`, request.url), request));
  }
  if (path.startsWith("/api/auth") || path.startsWith("/.well-known/")) {
    return auth.handler(request);
  }
  if (path === "/api/mcp") {
    return request.method === "POST"
      ? handleMcp(request)
      : json({ error: "method not allowed" }, 405);
  }
  if (path === "/api/health") return json({ ok: true, providers, live: liveReady });
  if (path === "/api/prior" && request.method === "GET") return handlePrior();

  const own = path === "/api/data" || path.startsWith("/api/data/");
  const assistants = path === "/api/assistants" || path.startsWith("/api/assistants/");
  if (
    own ||
    assistants ||
    path === "/api/runs" ||
    path === "/api/account" ||
    path === "/api/live"
  ) {
    // Cookies are sent across sites on some requests, so writes must come
    // from the app's own origin.
    if (request.method !== "GET" && request.headers.get("origin") !== new URL(baseURL).origin) {
      return json({ error: "forbidden" }, 403);
    }
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) return json({ error: "sign in required" }, 401);
    const expectedAccount = request.headers.get("x-peckless-account");
    if (expectedAccount !== null && expectedAccount !== session.user.id) {
      return json({ error: "account changed" }, 412);
    }
    if (path === "/api/live") return json({ live: await sealVersions(session.user.id) });
    if (path === "/api/runs") return handleRuns(request, session.user.id);
    if (assistants) {
      const clientId = path.slice("/api/assistants/".length) || null;
      return handleAssistants(request, session.user.id, clientId && decodeURIComponent(clientId));
    }
    if (path === "/api/account") {
      return request.method === "DELETE"
        ? deleteAccount(session.user.id)
        : json({ error: "not found" }, 404);
    }
    return handleData(request, session.user.id, path.slice("/api/data".length + 1));
  }

  return json({ error: "not found" }, 404);
}

export { route as DELETE, route as GET, route as POST, route as PUT };
