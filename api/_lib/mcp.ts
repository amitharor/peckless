import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { auth, mcpResource } from "./auth.js";
import { habits, keySpeeds, overview, pairTimings, recentRuns, weakSpots } from "./insights.js";

/**
 * The Peckless MCP server: read only insight into one typist's practice,
 * for AI assistants they connect. Each request gets a fresh server bound to
 * the user named in the verified access token.
 */
const asText = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  structuredContent: data as Record<string, unknown>,
});

const readOnly = { readOnlyHint: true, openWorldHint: false } as const;

function serverFor(userId: string): McpServer {
  // The tools never change, so say so. A client that asks to be told when
  // they do then gets an answer at once, instead of a stream held open
  // until the function is cut off at five minutes.
  const server = new McpServer(
    { name: "peckless", version: "1.0.0" },
    { capabilities: { tools: { listChanged: false } } },
  );
  server.registerTool(
    "get_overview",
    {
      title: "Typing overview",
      description:
        "The typist's totals and trend: runs, time, Flow speed (best and recent median), recent accuracy, target speed and Learn progress.",
      annotations: readOnly,
    },
    async () => asText(await overview(userId)),
  );
  server.registerTool(
    "get_weak_spots",
    {
      title: "Weak keys and pairs",
      description:
        "Keys and letter pairs worth practicing, worst first, with the evidence: too many first try errors, or slower than the target speed.",
      annotations: readOnly,
    },
    async () => asText(await weakSpots(userId)),
  );
  server.registerTool(
    "get_key_speeds",
    {
      title: "Speed of every key",
      description:
        "For each letter: usual speed in words per minute, first try error rate, how much evidence there is, and about how many sessions until it reaches the target speed.",
      annotations: readOnly,
    },
    async () => asText(await keySpeeds(userId)),
  );
  server.registerTool(
    "get_pair_timings",
    {
      title: "Timing of every letter pair",
      description:
        "Every letter pair typed: tries, mean and recent clean time in ms, and first try error rate.",
      annotations: readOnly,
    },
    async () => asText(await pairTimings(userId)),
  );
  server.registerTool(
    "get_habits",
    {
      title: "Habits and trends",
      description:
        "What slows this typist down, from a model trained on their keystrokes: how much each pattern (pairs like ed and un, row jumps, the outer keys, the end of a run and so on) multiplies the chance of a slip and the time per key, with how well the model predicts unseen keys. Also the learning curve forecast to the target speed, stamina across a run, and slips counted by kind.",
      annotations: readOnly,
    },
    async () => asText(await habits(userId)),
  );
  server.registerTool(
    "get_recent_runs",
    {
      title: "Recent runs",
      description: "Finished runs, newest first, optionally only one mode.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(200).default(20).describe("How many runs, 1 to 200."),
        mode: z
          .enum(["flow", "code", "drill", "learn"])
          .optional()
          .describe("Only runs of this mode."),
      }),
      annotations: readOnly,
    },
    async ({ limit, mode }) => asText(await recentRuns(userId, limit, mode)),
  );
  return server;
}

/** POST /api/mcp, for a bearer token that Peckless issued to a connected assistant. */
export const handleMcp = requireMcpAuth(
  auth,
  async (request, claims) => {
    const userId = claims.sub;
    if (!userId) return new Response("missing subject", { status: 401 });
    const handler = createMcpHandler(() => serverFor(userId), { responseMode: "json" });
    return handler.fetch(request);
  },
  { resource: mcpResource },
);
