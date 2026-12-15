import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FIRST_TOUCH_STORAGE_KEY,
  attributionFromVisit,
  captureFirstTouch,
  firstTouchAnalyticsProps,
  readFirstTouch,
} from "./signup-attribution";
import {
  sanitizeSignupAttribution,
  signupAttributionNote,
  signupAttributionTags,
  signupSourceLabel,
} from "@shared/signup-attribution";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
    map,
  };
}
const at = new Date("2026-12-15T14:00:00.000Z");
const site = (search: string, pathname = "/") => ({ search, pathname, hostname: "havofl.com" });

test("first visit records UTM params, the external referrer without its query, and the landing path", () => {
  const storage = memoryStorage();
  const touch = captureFirstTouch(
    site("?utm_source=TikTok&utm_medium=social&utm_campaign=first5&address=should-not-be-kept", "/estimate"),
    "https://www.tiktok.com/@havofl/video/1?private=secret",
    storage,
    at,
  );
  assert.deepEqual(touch, {
    utm_source: "TikTok",
    utm_medium: "social",
    utm_campaign: "first5",
    referring_domain: "tiktok.com",
    referrer: "https://www.tiktok.com/@havofl/video/1",
    landing_path: "/estimate",
    first_seen_at: "2026-12-15T14:00:00.000Z",
  });
  assert.ok(!storage.map.get(FIRST_TOUCH_STORAGE_KEY)!.includes("secret"));
  assert.ok(!storage.map.get(FIRST_TOUCH_STORAGE_KEY)!.includes("should-not-be-kept"));
});

test("first touch is never overwritten by a later visit", () => {
  const storage = memoryStorage();
  captureFirstTouch(site("?utm_source=tiktok"), "", storage, at);
  const later = captureFirstTouch(site("?utm_source=facebook"), "https://facebook.com/", storage, new Date("2026-12-20T00:00:00Z"));
  assert.equal(later?.utm_source, "tiktok");
  assert.equal(readFirstTouch(storage)?.utm_source, "tiktok");
});

test("a same-site referrer is ignored and a plain visit is labelled direct", () => {
  const visit = attributionFromVisit(site(""), "https://www.havofl.com/education", at);
  assert.equal(visit.referring_domain, undefined);
  assert.equal(visit.referrer, undefined);
  assert.equal(signupSourceLabel(visit), "direct");
  assert.equal(firstTouchAnalyticsProps(visit).signup_source, "direct");
});

test("analytics props are flat strings prefixed first_touch_", () => {
  const props = firstTouchAnalyticsProps({ utm_source: "reddit", utm_campaign: "first5" });
  assert.deepEqual(props, {
    signup_source: "reddit",
    first_touch_utm_source: "reddit",
    first_touch_utm_campaign: "first5",
  });
  assert.deepEqual(firstTouchAnalyticsProps(null), { signup_source: "direct" });
});

test("storage failures never throw", () => {
  const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  assert.equal(readFirstTouch(broken), null);
  assert.equal(captureFirstTouch(site("?utm_source=x"), "", broken, at)?.utm_source, "x");
  assert.equal(readFirstTouch(memoryStorage()), null);
});

test("server-side sanitizing keeps only known keys as short plain text", () => {
  const clean = sanitizeSignupAttribution({
    utm_source: "  face\nbook  ",
    utm_campaign: "x".repeat(500),
    referrer: "javascript:alert(1)",
    landing_path: "no-leading-slash",
    first_seen_at: "not a date",
    email: "someone@example.test",
    phone: "5555550100",
  });
  assert.deepEqual(Object.keys(clean ?? {}).sort(), ["utm_campaign", "utm_source"]);
  assert.equal(clean?.utm_source, "face book");
  assert.equal(clean?.utm_campaign?.length, 120);
  assert.equal(sanitizeSignupAttribution("tiktok"), null);
  assert.equal(sanitizeSignupAttribution([1, 2]), null);
  assert.equal(sanitizeSignupAttribution({}), null);
});

test("CRM tags and note name the source and campaign", () => {
  const attribution = { utm_source: "TikTok", utm_medium: "social", utm_campaign: "first5", landing_path: "/" };
  assert.deepEqual(signupAttributionTags(attribution), ["Havo Signup", "Havo source: tiktok", "Havo campaign: first5"]);
  assert.equal(signupAttributionNote(attribution), "Sign-up source: source tiktok, medium social, campaign first5, landing /");
  assert.deepEqual(signupAttributionTags(null), ["Havo Signup", "Havo source: direct"]);
  assert.match(signupAttributionNote(null), /direct/);
});

test("the launch link records tiktok / social / launch_dec14 on the home page", () => {
  const storage = memoryStorage();
  const link = new URL("https://havofl.com/?utm_source=tiktok&utm_medium=social&utm_campaign=launch_dec14");
  const touch = captureFirstTouch(
    { search: link.search, pathname: link.pathname, hostname: link.hostname }, "", storage, at,
  );
  assert.equal(touch?.utm_source, "tiktok");
  assert.equal(touch?.utm_medium, "social");
  assert.equal(touch?.utm_campaign, "launch_dec14");
  assert.equal(touch?.landing_path, "/");
  assert.deepEqual(signupAttributionTags(touch), ["Havo Signup", "Havo source: tiktok", "Havo campaign: launch_dec14"]);
  assert.equal(firstTouchAnalyticsProps(touch).first_touch_utm_campaign, "launch_dec14");
});

