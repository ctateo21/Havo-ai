import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PUBLIC_APP_ROUTES } from "@shared/public-routes";
import { TAMPA_BAY_PATHS } from "@shared/tampa-bay-pages";
import { breakdownPath, parseSharePrice, readSharedAddress, withTracking } from "./share-link";

test("share price accepts a listing price and rejects junk", () => {
  assert.equal(parseSharePrice("$450,000"), 450000);
  assert.equal(parseSharePrice("450000.40"), 450000);
  assert.equal(parseSharePrice("12"), null);
  assert.equal(parseSharePrice("0"), null);
  assert.equal(parseSharePrice("abc"), null);
  assert.equal(parseSharePrice("-5"), null);
  assert.equal(parseSharePrice("999999999"), null);
});

test("breakdown links keep the address, optional price, and UTM params", () => {
  const href = breakdownPath(
    "123 Bay St, Tampa, FL 33602",
    "?utm_source=tiktok&utm_medium=social&utm_campaign=tampa-homes&price=%24450%2C000&address=ignored",
  );
  const params = new URLSearchParams(href.split("?")[1]);
  assert.equal(href.startsWith("/estimate?"), true);
  assert.equal(params.get("address"), "123 Bay St, Tampa, FL 33602");
  assert.equal(params.get("services"), "all");
  assert.equal(params.get("share"), "1");
  assert.equal(params.get("price"), "450000");
  assert.equal(params.get("utm_source"), "tiktok");
  assert.equal(params.get("utm_medium"), "social");
  assert.equal(params.get("utm_campaign"), "tampa-homes");
  assert.equal(readSharedAddress("?address=123%20Bay%20St"), "123 Bay St");
});

test("tracking params survive a normal navigation and are not invented", () => {
  const href = withTracking("/select-service?address=1%20Main", "?utm_source=instagram&utm_content=bio");
  const params = new URLSearchParams(href.split("?")[1]);
  assert.equal(params.get("address"), "1 Main");
  assert.equal(params.get("utm_source"), "instagram");
  assert.equal(params.get("utm_content"), "bio");
  assert.equal(params.get("utm_campaign"), null);
});

test("Tampa Bay pages are public, linked, and listed in the sitemap", () => {
  for (const path of TAMPA_BAY_PATHS) {
    assert.equal(PUBLIC_APP_ROUTES.has(path), true, path);
  }
  const sitemap = readFileSync(new URL("../../public/sitemap.xml", import.meta.url), "utf8");
  const footer = readFileSync(new URL("../components/layout/footer.tsx", import.meta.url), "utf8");
  const header = readFileSync(new URL("../components/layout/header.tsx", import.meta.url), "utf8");
  for (const path of TAMPA_BAY_PATHS) {
    assert.match(sitemap, new RegExp(`<loc>https://havofl.com${path}</loc>`));
  }
  assert.match(footer, /href="\/tampa-bay-home-costs"/);
  assert.doesNotMatch(header, /tampa-bay-home-costs/);
  assert.match(header, /src="\/havo-logo\.png"/);
  assert.doesNotMatch(header, /@assets\/havo-logo/);
  assert.doesNotMatch(footer, /tateoco\.com/);
});
