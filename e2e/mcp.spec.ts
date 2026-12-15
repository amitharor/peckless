import { createHash, randomBytes } from "node:crypto";
import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import { finishLesson, freshEmail, signUp } from "./helpers.js";

const BASE = "http://localhost:4173";
const RESOURCE = `${BASE}/api/mcp`;
const REDIRECT = "http://127.0.0.1:4173/assistant-callback";

const base64url = (bytes: Buffer) => bytes.toString("base64url");

/** The assistant's own callback page: a stand in that just loads. */
const stubCallback = (page: Page) =>
  page.route(`${REDIRECT}**`, (route) =>
    route.fulfill({ status: 200, body: "back at the assistant" }),
  );

/** Registers a test assistant the way an MCP client would. */
async function register(request: APIRequestContext): Promise<string> {
  const response = await request.post("/api/auth/oauth2/register", {
    data: {
      client_name: "Test Assistant",
      // Desktop assistants register as native apps with a loopback callback.
      application_type: "native",
      redirect_uris: [REDIRECT],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { client_id: string }).client_id;
}

/** Calls one MCP method with a bearer token, as a stateless 2025 client. */
async function call(request: APIRequestContext, token: string, method: string, params = {}) {
  const response = await request.post("/api/mcp", {
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
    },
    data: { jsonrpc: "2.0", id: 1, method, params },
  });
  expect(response.status()).toBe(200);
  // The answer may come as plain JSON or as one server sent event.
  const body = await response.text();
  const json = body.startsWith("{")
    ? body
    : (body.split("\n").find((line) => line.startsWith("data:")) ?? "").slice(5);
  return JSON.parse(json) as { result: Record<string, unknown> };
}

test.describe("MCP connector", () => {
  test("refuses a request without a token and says where to sign in", async ({ request }) => {
    const response = await request.post("/api/mcp", { data: {} });
    expect(response.status()).toBe(401);
    expect(response.headers()["www-authenticate"]).toContain(
      `${BASE}/.well-known/oauth-protected-resource/api/mcp`,
    );
    const metadata = await (
      await request.get("/.well-known/oauth-protected-resource/api/mcp")
    ).json();
    expect(metadata).toMatchObject({ resource: RESOURCE, scopes_supported: ["insights:read"] });
    const server = await (await request.get("/.well-known/oauth-authorization-server")).json();
    expect(server).toMatchObject({ issuer: `${BASE}/api/auth` });
  });

  test("a typist approves an assistant, which then reads their practice", async ({
    page,
    request,
  }) => {
    await signUp(page, freshEmail());
    // The lesson uploads as a run in the background; wait for it, or the
    // next navigation can cancel the upload before the server has it.
    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/runs") &&
        response.request().method() === "POST" &&
        response.ok(),
    );
    await finishLesson(page);
    await saved;
    await stubCallback(page);
    const clientId = await register(request);

    const verifier = base64url(randomBytes(32));
    const challenge = base64url(createHash("sha256").update(verifier).digest());
    const authorize = new URL(`${BASE}/api/auth/oauth2/authorize`);
    for (const [key, value] of Object.entries({
      response_type: "code",
      client_id: clientId,
      redirect_uri: REDIRECT,
      scope: "openid offline_access insights:read",
      state: "xyz",
      code_challenge: challenge,
      code_challenge_method: "S256",
      resource: RESOURCE,
    })) {
      authorize.searchParams.set(key, value);
    }

    await page.goto(authorize.toString());
    await expect(page.getByRole("heading", { name: "Connect Test Assistant?" })).toBeVisible();
    await expect(
      page.getByText("Read your stats, weak keys, key speeds and recent runs"),
    ).toBeVisible();
    const [callback] = await Promise.all([
      page.waitForURL((url) => url.href.startsWith(REDIRECT)),
      page.getByRole("button", { name: "Allow read access" }).click(),
    ]);
    void callback;
    const returned = new URL(page.url());
    expect(returned.searchParams.get("state")).toBe("xyz");
    const code = returned.searchParams.get("code") ?? "";

    const token = await request.post("/api/auth/oauth2/token", {
      form: {
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT,
        client_id: clientId,
        code_verifier: verifier,
        resource: RESOURCE,
      },
    });
    expect(token.status(), await token.text()).toBe(200);
    const { access_token: accessToken } = (await token.json()) as { access_token: string };

    const tools = await call(request, accessToken, "tools/list");
    const names = (tools.result.tools as { name: string }[]).map((tool) => tool.name).sort();
    expect(names).toEqual([
      "get_habits",
      "get_key_speeds",
      "get_overview",
      "get_pair_timings",
      "get_recent_runs",
      "get_weak_spots",
    ]);

    const overview = await call(request, accessToken, "tools/call", { name: "get_overview" });
    // A Learn lesson is a run, and the course reports its keys.
    expect(overview.result.structuredContent).toMatchObject({
      runs: 1,
      runsByMode: { learn: 1 },
      learn: { started: true, lessons: 1, keysInPlay: [..."asdfjkle"] },
    });

    // With a few keys behind it the model says it has nothing to report yet.
    const habits = await call(request, accessToken, "tools/call", { name: "get_habits" });
    expect(habits.result.structuredContent).toMatchObject({
      model: { ready: false, factors: [] },
      learningCurve: { forecast: null },
    });

    // A newer client asks to hear when the tools change. They never do, so the
    // answer comes at once rather than as a stream left open.
    const revision = "2026-07-28";
    const listen = await request.post("/api/mcp", {
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": revision,
        "mcp-method": "subscriptions/listen",
      },
      data: {
        jsonrpc: "2.0",
        id: 7,
        method: "subscriptions/listen",
        params: {
          notifications: { toolsListChanged: true },
          _meta: {
            "io.modelcontextprotocol/protocolVersion": revision,
            "io.modelcontextprotocol/clientCapabilities": {},
            "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
          },
        },
      },
      timeout: 5000,
    });
    expect(listen.status()).toBe(200);
    expect(await listen.text()).toContain('"resultType":"complete"');

    // The account panel lists the assistant, and disconnecting it stops renewal.
    await page.goto("/");
    await page.getByRole("button", { name: "Test", exact: true }).click();
    await expect(page.getByText("Test Assistant")).toBeVisible();
    await page.getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByText("Test Assistant")).toBeHidden();
    const { refresh_token: refreshToken } = (await token.json()) as { refresh_token: string };
    const renewed = await request.post("/api/auth/oauth2/token", {
      form: { grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId },
    });
    expect(renewed.status()).toBe(400);
  });

  test("a typist can refuse, and the assistant gets no code", async ({ page, request }) => {
    await signUp(page, freshEmail());
    await stubCallback(page);
    const clientId = await register(request);
    const authorize = new URL(`${BASE}/api/auth/oauth2/authorize`);
    authorize.search = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: REDIRECT,
      scope: "insights:read",
      state: "no",
      code_challenge: base64url(createHash("sha256").update("v".repeat(43)).digest()),
      code_challenge_method: "S256",
      resource: RESOURCE,
    }).toString();
    await page.goto(authorize.toString());
    await Promise.all([
      page.waitForURL((url) => url.href.startsWith(REDIRECT)),
      page.getByRole("button", { name: "Do not allow" }).click(),
    ]);
    const returned = new URL(page.url());
    expect(returned.searchParams.get("code")).toBeNull();
    expect(returned.searchParams.get("error"), returned.toString()).toBe("access_denied");
  });
});
