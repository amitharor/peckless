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
  ".mp4": "video/mp4",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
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
    [
      "/",
      "/connect",
      "/stats",
      "/history",
      "/film",
      "/lab",
      "/settings",
      "/account",
      "/progress",
      "/weak-spots",
      "/runs",
    ].includes(path)
      ? "index.html"
      : path,
  );
  try {
    const body = await readFile(file);
    res.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
    res.setHeader("accept-ranges", "bytes");
    // Video seeks by asking for byte ranges, as it does on Vercel.
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
    if (range) {
      const start = range[1] ? Number(range[1]) : 0;
      const end = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
      res.statusCode = 206;
      res.setHeader("content-range", `bytes ${start}-${end}/${body.length}`);
      res.end(body.subarray(start, end + 1));
      return;
    }
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.end("not found");
  }
}).listen(PORT, () => console.log(`peckless on http://localhost:${PORT}`));
