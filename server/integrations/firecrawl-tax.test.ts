import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { firecrawlRequest, scrapeTaxPage } from "./firecrawl-tax";
import { fetchOfficialBill } from "./official-county-bills";

const TEST_KEY = "test-firecrawl-key";

function withKey(t: TestContext, key: string | null = TEST_KEY) {
  const original = process.env.FIRECRAWL_API_KEY;
  if (key === null) delete process.env.FIRECRAWL_API_KEY;
  else process.env.FIRECRAWL_API_KEY = key;
  t.after(() => {
    if (original === undefined) delete process.env.FIRECRAWL_API_KEY;
    else process.env.FIRECRAWL_API_KEY = original;
  });
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const scrapeResult = (url: string, markdown: string, statusCode = 200) => json({
  success: true,
  data: { markdown, links: [], metadata: { scrapeId: "scrape-1", url, statusCode } },
});

test("a missing FIRECRAWL_API_KEY fails before any network call", async (t) => {
  withKey(t, null);
  const fetch = t.mock.method(globalThis, "fetch", async () => json({ success: true }));
  await assert.rejects(firecrawlRequest("/scrape", "POST", {}), /FIRECRAWL_API_KEY not set/);
  assert.equal(fetch.mock.callCount(), 0);
});

test("requests go to Firecrawl v2 with bearer auth and return the parsed body", async (t) => {
  withKey(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => json({ success: true, data: { ok: 1 } }));
  const result = await firecrawlRequest("/scrape", "POST", { url: "https://county-taxes.net/" });
  assert.deepEqual(result, { success: true, data: { ok: 1 } });
  const [url, init] = fetch.mock.calls[0].arguments as [string, RequestInit];
  assert.equal(url, "https://api.firecrawl.dev/v2/scrape");
  assert.equal((init.headers as Record<string, string>).Authorization, `Bearer ${TEST_KEY}`);
  assert.equal(init.method, "POST");
});

test("a non-2xx Firecrawl response fails without retrying or exposing the body", async (t) => {
  withKey(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("PRIVATE provider body", { status: 500 }));
  await assert.rejects(firecrawlRequest("/scrape", "POST", {}), (error: Error) => {
    assert.equal(error.message, "Firecrawl request failed (500)");
    assert.doesNotMatch(error.message, /PRIVATE/);
    return true;
  });
  assert.equal(fetch.mock.callCount(), 1);
});

test("a Firecrawl success:false body is reported as an unloadable official page", async (t) => {
  withKey(t);
  t.mock.method(globalThis, "fetch", async () => json({ success: false, error: "blocked" }));
  await assert.rejects(firecrawlRequest("/scrape", "POST", {}), /could not load the official page/);
});

async function settle() {
  for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
}

test("a 429 is retried once after ten seconds and then succeeds", async (t) => {
  withKey(t);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => (++calls === 1 ? json({}, 429) : json({ success: true, data: "second" })));
  const pending = firecrawlRequest("/scrape", "POST", {});
  await settle();
  assert.equal(calls, 1);
  t.mock.timers.tick(9_999);
  await settle();
  assert.equal(calls, 1, "retry must wait the full ten seconds");
  t.mock.timers.tick(1);
  assert.deepEqual(await pending, { success: true, data: "second" });
  assert.equal(calls, 2);
});

test("a second 429 is reported as Firecrawl busy", async (t) => {
  withKey(t);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => { calls++; return json({}, 429); });
  const pending = firecrawlRequest("/scrape", "POST", {});
  const outcome = assert.rejects(pending, /Firecrawl busy/);
  await settle();
  t.mock.timers.tick(10_000);
  await outcome;
  assert.equal(calls, 2);
});

test("a scraped official page with a non-2xx status is unavailable", async (t) => {
  withKey(t);
  t.mock.method(globalThis, "fetch", async () => scrapeResult("https://county-taxes.net/fl-lee/property-tax", "", 404));
  await assert.rejects(scrapeTaxPage("https://county-taxes.net/fl-lee/property-tax"), /Official page was unavailable/);
});

const PARCEL = "TESTPARCEL0001";
const ACCOUNT_PATH = encodeURIComponent(Buffer.from(`lee:real_estate:${PARCEL}`).toString("base64"));
const ACCOUNT_URL = `https://county-taxes.net/fl-lee/property-tax/${ACCOUNT_PATH}`;
const BILL_URL = `${ACCOUNT_URL}/bills/2026-annual`;
const ACCOUNT_MD = `# Real estate account ${PARCEL}\n\n[2026 Annual bill](${BILL_URL})\n`;
const billMarkdown = (parcel: string) => [
  `# 2026 Annual bill`,
  `Account ${parcel}`,
  `## Ad Valorem Taxes`,
  `| COUNTY GENERAL | 4.0000 | $250,000 | $0 | $250,000 | $1,000.00 |`,
  `| Total Ad Valorem Taxes | 4.0000 | | | | $1,000.00 |`,
  `## Non-Ad Valorem Assessments`,
  `| STORMWATER | $30.00 |`,
  `| SOLID WASTE | $20.50 |`,
  `| Total Non-Ad Valorem Assessments | $50.50 |`,
  `Combined taxes and assessments $1,050.50`,
].join("\n");

function mockTaxSys(t: TestContext, billParcel = PARCEL) {
  const requested: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const { url } = JSON.parse(String(init.body));
    requested.push(url);
    if (url.includes("search_query=")) return scrapeResult(ACCOUNT_URL, ACCOUNT_MD);
    if (url === BILL_URL) return scrapeResult(BILL_URL, billMarkdown(billParcel));
    return json({}, 404);
  });
  return requested;
}

test("TaxSys bills are read through Firecrawl and reconciled in cents", async (t) => {
  withKey(t);
  const requested = mockTaxSys(t);
  const bill = await fetchOfficialBill("lee", PARCEL, 2026);
  assert.deepEqual(requested, [
    `https://county-taxes.net/fl-lee/property-tax?search_query=${PARCEL}`,
    BILL_URL,
  ]);
  assert.equal(bill.taxYear, 2026);
  assert.equal(bill.adValoremCents, 100_000);
  assert.equal(bill.navCents, 5_050);
  assert.equal(bill.combinedCents, 105_050);
  assert.deepEqual(bill.lines, [
    { name: "STORMWATER", amount: 30 },
    { name: "SOLID WASTE", amount: 20.5 },
  ]);
  assert.equal(bill.url, BILL_URL);
});

test("a TaxSys bill for a different parcel is rejected", async (t) => {
  withKey(t);
  mockTaxSys(t, "OTHERPARCEL9999");
  await assert.rejects(fetchOfficialBill("lee", PARCEL, 2026), /Annual bill parcel does not match/);
});

test("TaxSys bills fail clearly without a Firecrawl key", async (t) => {
  withKey(t, null);
  const fetch = t.mock.method(globalThis, "fetch", async () => json({}));
  await assert.rejects(fetchOfficialBill("hillsborough", "1935570000", 2026), /FIRECRAWL_API_KEY not set/);
  assert.equal(fetch.mock.callCount(), 0);
});
