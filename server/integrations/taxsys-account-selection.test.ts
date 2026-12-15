import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { Script } from "node:vm";
import { fetchOfficialBill, PICK_REAL_ESTATE_RESULT_SOURCE } from "./official-county-bills";

const pick: (texts: string[], account: string) => number =
  new Function(`${PICK_REAL_ESTATE_RESULT_SOURCE}; return pickRealEstateResult;`)();

const LEE = "16-46-25-07-00079.0250";
// Shapes of county-taxes.net result cards (owner details left out).
const realEstate = `Result\nAccount ${LEE}\nOwner/Address\n18226 MAPLE RD\nView`;
const businessTax = (id: string) => `Account ${id}\nAddress\n${LEE}\n18226 MAPLE RD\nFORT MYERS 33967\nView`;

test("picks the real-estate account when business-tax accounts share the parcel", () => {
  assert.equal(pick([realEstate, businessTax("BH 00 1020 55"), businessTax("BH 00 1020 38"), "Account BR 00 2278 10\nView"], LEE), 0);
  assert.equal(pick([businessTax("BH 00 1020 55"), realEstate], LEE), 1);
});

test("excludes tangible and business-tax results that carry the parcel", () => {
  assert.equal(pick([`Tangible personal property\nAccount ${LEE}\nView`, realEstate], LEE), 1);
  assert.equal(pick([`Local business tax\n${LEE}\nView`, `${LEE}\n18226 MAPLE RD\nView`], LEE), 1);
});

test("keeps the earlier match when result cards have no Account label", () => {
  assert.equal(pick(["Other parcel\nView", `Parcel ${LEE}\nView`], LEE), 1);
});

test("fails when there is not exactly one real-estate account", () => {
  assert.equal(pick(["Account 99-99\nView", "Account 98-98\nView"], LEE), -1, "nothing mentions the parcel");
  assert.equal(pick([realEstate, realEstate], LEE), -2, "two accounts claim the parcel");
  assert.equal(pick([businessTax("BH 1"), businessTax("BH 2")], LEE), -2, "only non-real-estate accounts mention it");
});

test("Hillsborough-style prefixed account labels match the normalized query", () => {
  assert.equal(pick([`Account A0000080100\n19859 ANGEL LN\nView`, businessTax("BR 1")], "A0000080100"), 0);
});

// Full TaxSys read where the search does not open the account directly.
const accountPath = (type: string) =>
  encodeURIComponent(Buffer.from(`lee:${type}:${LEE}`).toString("base64"));
const ACCOUNT_URL = `https://county-taxes.net/fl-lee/property-tax/${accountPath("real_estate")}`;
const BILL_URL = `${ACCOUNT_URL}/bills/2026-annual`;
const SEARCH_URL = `https://county-taxes.net/fl-lee/property-tax?search_query=${encodeURIComponent(LEE)}`;
const BILL_MD = [
  "# 2026 Annual bill",
  `Account ${LEE}`,
  "## Ad Valorem Taxes",
  "| COUNTY GENERAL | 4.0000 | $250,000 | $0 | $250,000 | $1,000.00 |",
  "| Total Ad Valorem Taxes | 4.0000 | | | | $1,000.00 |",
  "## Non-Ad Valorem Assessments",
  "| FIRE | $25.00 |",
  "| Total Non-Ad Valorem Assessments | $25.00 |",
  "Combined taxes and assessments $1,025.00",
].join("\n");

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
const scraped = (url: string, markdown: string) =>
  json({ success: true, data: { markdown, links: [], metadata: { scrapeId: "s-1", url, statusCode: 200 } } });

function mockSearchWithSimilarResults(t: TestContext, openedUrl: string) {
  const original = process.env.FIRECRAWL_API_KEY;
  process.env.FIRECRAWL_API_KEY = "test-key";
  t.after(() => { if (original === undefined) delete process.env.FIRECRAWL_API_KEY; else process.env.FIRECRAWL_API_KEY = original; });
  t.mock.method(console, "info", () => {});
  const scripts: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/interact")) {
      if (init.method === "DELETE") return json({ success: true });
      const { code } = JSON.parse(String(init.body));
      scripts.push(code);
      return json({ success: true, data: { stdout: JSON.stringify({ url: openedUrl }) } });
    }
    const { url: page } = JSON.parse(String(init.body));
    if (page === SEARCH_URL) return scraped(SEARCH_URL, `Result\nAccount ${LEE}\nSimilar Result(s)\nAccount BH 00 1020 55\n${LEE}`);
    if (page === ACCOUNT_URL) return scraped(ACCOUNT_URL, `Account ${LEE}\n[2026 Annual bill](${BILL_URL})`);
    if (page === BILL_URL) return scraped(BILL_URL, BILL_MD);
    throw new Error(`unexpected page ${page}`);
  });
  return scripts;
}

test("a search with similar results opens the real-estate account in the browser step", async (t) => {
  const scripts = mockSearchWithSimilarResults(t, ACCOUNT_URL);
  const bill = await fetchOfficialBill("lee", "16462507000790250", 2026);
  assert.equal(scripts.length, 1);
  assert.match(scripts[0], /function pickRealEstateResult/);
  assert.doesNotThrow(() => new Script(`(async () => { ${scripts[0]}\n })()`));
  assert.deepEqual([bill.adValoremCents, bill.navCents, bill.combinedCents], [100_000, 2_500, 102_500]);
  assert.equal(bill.url, BILL_URL);
});

test("an opened tangible or business account is still rejected", async (t) => {
  mockSearchWithSimilarResults(t, `https://county-taxes.net/fl-lee/property-tax/${accountPath("tangible")}`);
  await assert.rejects(fetchOfficialBill("lee", "16462507000790250", 2026), /not matching real estate/);
});
