/**
 * Runs the API and the built web app on one local port, for end to end
 * tests against a local Postgres. Production uses Vercel instead.
 */
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { route } from "../api/index.js";

const PORT = Number(process.env.PORT ?? 4173);
const DIST = join(import.meta.dirname, "../apps/web/dist");
const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
};

createServer(async (req, res) => {
  const url = `http://localhost:${PORT}${req.url ?? "/"}`;
  if (req.url?.startsWith("/api") || req.url?.startsWith("/.well-known/")) {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (typeof value === "string") headers.set(name, value);
    }
    const hasBody = req.method !== "GET" && req.method !== "HEAD";
    const response = await route(
      new Request(url, {
        method: req.method ?? "GET",
        headers,
        body: hasBody ? Buffer.concat(chunks) : null,
      }),
    );
    res.statusCode = response.status;
    response.headers.forEach((value, name) => {
      if (name !== "set-cookie") res.setHeader(name, value);
    });
    res.setHeader("set-cookie", response.headers.getSetCookie());
    res.end(Buffer.from(await response.arrayBuffer()));
    return;
  }
  const path = normalize(new URL(url).pathname);
  const file = join(
    DIST,
    ["/", "/connect", "/stats", "/history", "/lab", "/settings", "/account"].includes(path)
      ? "index.html"
      : path,
  );
  try {
    res.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
    res.end(await readFile(file));
  } catch {
    res.statusCode = 404;
    res.end("not found");
  }
}).listen(PORT, () => console.log(`peckless on http://localhost:${PORT}`));
