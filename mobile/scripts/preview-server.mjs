/**
 * Serves the Expo web export and proxies /api to havofl.com.
 * Same-origin so mobile Safari can keep the first-quote cookie.
 * Does not write to the production database itself; it only forwards
 * the same public estimate requests the website already makes.
 */
import http from "node:http";
import https from "node:https";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TARGET = process.env.HAVO_PROXY_TARGET || "https://havofl.com";
const PORT = Number(process.env.HAVO_PREVIEW_PORT || 4173);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".map": "application/json",
};

function rewriteCookie(cookie) {
  return String(cookie)
    .replace(/;\s*Domain=[^;]*/gi, "")
    .replace(/;\s*Secure/gi, "")
    .replace(/;\s*SameSite=[^;]*/gi, "; SameSite=Lax");
}

function sendFile(res, filePath) {
  const ext = path.extname(filePath);
  res.writeHead(200, {
    "content-type": TYPES[ext] || "application/octet-stream",
    "cache-control": ext === ".html" ? "no-store" : "public, max-age=300",
  });
  fs.createReadStream(filePath).pipe(res);
}

function proxy(req, res) {
  const url = new URL(req.url || "/", TARGET);
  const headers = { ...req.headers, host: url.host };
  delete headers.origin;
  delete headers.referer;
  const upstream = https.request(url, { method: req.method, headers }, (up) => {
    const out = { ...up.headers };
    const cookies = up.headers["set-cookie"];
    if (Array.isArray(cookies)) out["set-cookie"] = cookies.map(rewriteCookie);
    res.writeHead(up.statusCode || 502, out);
    up.pipe(res);
  });
  upstream.on("error", (err) => {
    res.writeHead(502, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: err.message }));
  });
  req.pipe(upstream);
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  if (urlPath.startsWith("/api/")) {
    proxy(req, res);
    return;
  }
  const safe = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, "");
  let filePath = path.join(ROOT, safe === "/" ? "index.html" : safe);
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    sendFile(res, filePath);
    return;
  }
  sendFile(res, path.join(ROOT, "index.html"));
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Havo preview http://127.0.0.1:${PORT} -> ${TARGET}`);
});
