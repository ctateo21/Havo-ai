/**
 * Local reverse proxy so Expo web can call havofl.com during development.
 * Native iOS fetch does not send Origin; browsers do, and production CORS
 * only allows the website origins. This proxy strips Origin, keeps a guest
 * quote cookie jar, and answers browser CORS.
 */
import http from "node:http";
import https from "node:https";

const TARGET = process.env.HAVO_PROXY_TARGET || "https://havofl.com";
const PORT = Number(process.env.HAVO_PROXY_PORT || 8787);

let guestCookie = "";

function corsHeaders(req) {
  const origin = req.headers.origin || "http://localhost:8081";
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "access-control-allow-headers": "Content-Type, Authorization, X-Quote-Access, X-Havo-Guest-Quote",
    "access-control-allow-methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    "access-control-expose-headers": "X-Havo-Guest-Quote",
    vary: "Origin",
  };
}

const server = http.createServer((req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, corsHeaders(req));
    res.end();
    return;
  }
  const url = new URL(req.url || "/", TARGET);
  const headers = { ...req.headers, host: url.host };
  delete headers.origin;
  delete headers.referer;
  if (guestCookie && !headers.cookie) headers.cookie = guestCookie;
  if (guestCookie && headers.cookie && !String(headers.cookie).includes("havo_first_quote=")) {
    headers.cookie = `${headers.cookie}; ${guestCookie}`;
  }
  const guestHeader = headers["x-havo-guest-quote"];
  if (!guestCookie && typeof guestHeader === "string" && guestHeader) {
    headers.cookie = `havo_first_quote=${guestHeader}`;
  }
  const upstream = https.request(url, { method: req.method, headers }, (up) => {
    const setCookie = up.headers["set-cookie"];
    if (Array.isArray(setCookie)) {
      const match = setCookie.map(String).find((c) => c.startsWith("havo_first_quote="));
      if (match) guestCookie = match.split(";")[0];
    }
    const out = { ...up.headers, ...corsHeaders(req) };
    if (guestCookie) out["x-havo-guest-quote"] = guestCookie.replace(/^havo_first_quote=/, "");
    res.writeHead(up.statusCode || 502, out);
    up.pipe(res);
  });
  upstream.on("error", (err) => {
    res.writeHead(502, { "content-type": "application/json", ...corsHeaders(req) });
    res.end(JSON.stringify({ error: err.message }));
  });
  req.pipe(upstream);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Havo web proxy http://127.0.0.1:${PORT} -> ${TARGET}`);
});
