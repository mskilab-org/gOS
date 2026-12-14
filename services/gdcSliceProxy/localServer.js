/**
 * Local development server for the GDC slicing proxy.
 *
 *   node services/gdcSliceProxy/localServer.js
 *
 * Listens on 127.0.0.1 only. For convenience on a developer machine it falls
 * back to GDC_TOKEN from the environment or .env.development.local when the
 * browser sends no token. A deployed proxy must never do that.
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const { createHandler } = require("./handler");

const PORT = Number(process.env.GDC_SLICE_PORT || 3003);
const HOST = "127.0.0.1";
const ALLOWED_ORIGINS = (
  process.env.GDC_SLICE_ALLOWED_ORIGINS ||
  "http://localhost:3001,http://127.0.0.1:3001,http://localhost:3000,http://127.0.0.1:3000"
).split(",");

function readLocalToken() {
  if (process.env.GDC_TOKEN) return process.env.GDC_TOKEN;
  try {
    const envFile = path.join(__dirname, "..", "..", ".env.development.local");
    const line = fs
      .readFileSync(envFile, "utf8")
      .split("\n")
      .find((l) => l.startsWith("GDC_TOKEN="));
    return line ? line.slice("GDC_TOKEN=".length).trim().replace(/^["']|["']$/g, "") : null;
  } catch (err) {
    return null;
  }
}

const fallbackToken = readLocalToken();
const handle = createHandler({ allowedOrigins: ALLOWED_ORIGINS, fallbackToken });

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://${HOST}:${PORT}`);
    const started = Date.now();
    const response = await handle({
      method: req.method,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      headers: req.headers,
      baseUrl: `http://${req.headers.host || `${HOST}:${PORT}`}`,
    });
    res.writeHead(response.status, response.headers);
    res.end(response.body);
    // Path and query only: never headers, which carry the token.
    console.log(
      `${req.method} ${url.pathname}${url.search} -> ${response.status} ${response.body.length}B ${Date.now() - started}ms`
    );
  })
  .listen(PORT, HOST, () => {
    console.log(
      `GDC slice proxy on http://${HOST}:${PORT} (local token fallback: ${fallbackToken ? "on" : "off"})`
    );
  });
