import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import test from "node:test";
import compression from "compression";
import express from "express";

test("the production server compresses responses before any route or static file", () => {
  const index = readFileSync("server/index.ts", "utf8");
  const use = index.indexOf("app.use(compression())");
  assert.ok(use > 0, "compression middleware is installed");
  assert.ok(use < index.indexOf("registerRoutes(app)"), "before API routes");
  assert.ok(use < index.indexOf("serveStatic(app)"), "before static files");
});

test("JS is served with brotli or gzip as the browser asks", async () => {
  const app = express();
  app.use(compression());
  const script = "export const havo = " + JSON.stringify("x".repeat(20_000)) + ";";
  app.get("/app.js", (_req, res) => res.type("application/javascript").send(script));
  const server = app.listen(0);
  try {
    const { port } = server.address() as AddressInfo;
    const url = "http://127.0.0.1:" + port + "/app.js";
    const br = await fetch(url, { headers: { "accept-encoding": "br, gzip" } });
    assert.equal(br.headers.get("content-encoding"), "br");
    assert.equal(await br.text(), script);
    const gzip = await fetch(url, { headers: { "accept-encoding": "gzip" } });
    assert.equal(gzip.headers.get("content-encoding"), "gzip");
    const plain = await fetch(url, { headers: { "accept-encoding": "identity" } });
    assert.equal(plain.headers.get("content-encoding"), null);
  } finally {
    server.close();
  }
});
