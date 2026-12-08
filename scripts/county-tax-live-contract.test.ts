/**
 * Opt-in live contract checks for county property-tax providers.
 *
 * These call the same fetchers production uses for current owner bills:
 * resolveParcel to identify the parcel, then fetchOfficialBill. Pinellas,
 * Polk and Manatee bills come from their collector sites over direct HTTP.
 * TaxSys counties (Hillsborough, Lee) come from county-taxes.net through
 * Firecrawl and are skipped when FIRECRAWL_API_KEY is absent.
 *
 * Bill fixtures are public, taxable parcels (single-family homes, plus the
 * existing Pinellas and Polk commercial fixtures). Government-owned parcels
 * are exempt and bill $0 ad valorem, so they must not be used here. Every
 * bill must have ad valorem tax and a combined total above $0; non-ad valorem
 * assessments may be $0. Amounts change every year, so none are pinned.
 *
 * Deliberately lives outside the normal unit-test globs. Run explicitly with:
 *   npm run test:live:county-tax
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  lookupManateeParcel,
  lookupPinellasParcel,
} from "../server/integrations/county-parcel-lookup";
import {
  assertRealEstateAccount,
  fetchOfficialBill,
  type OfficialBill,
} from "../server/integrations/official-county-bills";
import { assertTaxableBill } from "../server/integrations/official-bill-contract";
import { currentBillYear } from "../server/integrations/official-tax-cache";
import {
  resolveParcel,
  type CountySlug,
} from "../server/integrations/parcel-resolver";

interface BillFixture {
  county: CountySlug;
  query: string;
  situsAddress: string;
  situsCity: string;
  collectorHost: string;
  firecrawl: boolean;
}

const PINELLAS_FIXTURE = {
  query: "501 5th Ave NE, St Petersburg, FL 33701",
  situsAddress: "501 5TH AVE NE",
  situsCity: "ST PETERSBURG",
} as const;

const MANATEE_FIXTURE = {
  query: "1305 17th St W, Palmetto, FL 34221",
  situsAddress: "1305 17TH ST W",
  situsCity: "PALMETTO",
} as const;

const BILL_FIXTURES: BillFixture[] = [
  { county: "pinellas", ...PINELLAS_FIXTURE, collectorHost: "pinellas.floridatax.us", firecrawl: false },
  {
    county: "polk",
    query: "45098 Hwy 54, Lakeland, FL 33809",
    situsAddress: "45098 HWY 54",
    situsCity: "LAKELAND",
    collectorHost: "polk.floridatax.us",
    firecrawl: false,
  },
  {
    // Single-family home with no non-ad valorem assessments: the collector
    // omits the assessments table, which the reader must still handle.
    county: "manatee",
    query: "1318 67th St W, Bradenton, FL 34209",
    situsAddress: "1318 67TH ST W",
    situsCity: "BRADENTON",
    collectorHost: "secure.taxcollector.com",
    firecrawl: false,
  },
  {
    // Single-family home.
    county: "hillsborough",
    query: "19859 Angel Ln, Odessa, FL 33556",
    situsAddress: "19859 ANGEL LN",
    situsCity: "ODESSA",
    collectorHost: "county-taxes.net",
    firecrawl: true,
  },
  {
    // Single-family home whose search also lists business-tax accounts for
    // the same parcel; the reader must pick the real-estate account.
    county: "lee",
    query: "18226 Maple Rd, Fort Myers, FL 33967",
    situsAddress: "18226 MAPLE RD",
    situsCity: "FORT MYERS",
    collectorHost: "county-taxes.net",
    firecrawl: true,
  },
];

const FIRECRAWL_SKIP = process.env.FIRECRAWL_API_KEY
  ? false
  : "FIRECRAWL_API_KEY is not set; TaxSys bills are read through Firecrawl";

function assertPositiveParcelId(value: string): void {
  assert.match(value, /^\d+$/, "parcel ID must contain only digits");
  assert.ok(BigInt(value) > 0n, "parcel ID must be positive");
}

const normalized = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** The shape production stores and shows, for a taxable parcel. */
function assertOfficialBillShape(bill: OfficialBill, fixture: BillFixture, year: number): void {
  const keys = Object.keys(bill).filter(key => (bill as any)[key] !== undefined).sort();
  const expected = ["adValoremCents", "combinedCents", "fetchedAt", "lines", "navCents", "snapshot", "taxYear", "url"];
  if (fixture.county === "pinellas") expected.push("situsAddress");
  assert.deepEqual(keys, expected.sort());
  assert.equal(bill.taxYear, year, "bill must be the current annual bill year");
  // Ad valorem and combined > $0, all totals whole cents, everything reconciles.
  assertTaxableBill(bill, `${fixture.county} ${year} bill`);
  for (const line of bill.lines) assert.deepEqual(Object.keys(line).sort(), ["amount", "name"]);
  assert.equal(new URL(bill.url).hostname, fixture.collectorHost);
  assert.ok(Number.isFinite(Date.parse(bill.fetchedAt)));
  assert.equal(typeof bill.snapshot, "string");
  if (fixture.firecrawl) {
    assert.match(bill.url, /\/bills\//, "TaxSys bill must come from an annual bill page");
    assertRealEstateAccount(bill.url, fixture.county);
  }
}

/**
 * Pinellas lookups return the dashed parcel ID as `account` (the value
 * production passes to the collector) and the 18-digit STRAP separately.
 */
function assertPinellasParcelIds(parcel: { account: string; strap: string }): void {
  assert.match(
    parcel.account,
    /^\d{2}-\d{2}-\d{2}-\d{5}-\d{3}-\d{4}$/,
    "Pinellas account must be the dashed parcel ID",
  );
  assertPositiveParcelId(parcel.strap);
  assert.match(parcel.strap, /^\d{18}$/, "Pinellas STRAP must contain 18 digits");
}

test("Pinellas ArcGIS fixture preserves strict parcel identity and shape", async () => {
  const parcel = await lookupPinellasParcel(PINELLAS_FIXTURE.query);
  assert.ok(parcel, "Pinellas fixture did not resolve");
  assert.deepEqual(Object.keys(parcel).sort(), [
    "account",
    "justValue",
    "situsAddress",
    "situsCity",
    "strap",
    "taxDistrict",
  ]);
  assert.equal(parcel.situsAddress, PINELLAS_FIXTURE.situsAddress);
  // The lookup races several Pinellas sources and one returns no city.
  assert.ok(
    parcel.situsCity === "" || parcel.situsCity === PINELLAS_FIXTURE.situsCity,
    `Pinellas city must be empty or ${PINELLAS_FIXTURE.situsCity}`,
  );
  assertPinellasParcelIds(parcel);
  assert.ok(
    parcel.taxDistrict === null ||
      (typeof parcel.taxDistrict === "string" && parcel.taxDistrict.length > 0),
    "Pinellas tax district must be null or a non-empty string",
  );
  assert.ok(
    parcel.justValue === null ||
      (Number.isFinite(parcel.justValue) && parcel.justValue > 0),
    "Pinellas just value must be null or a positive number",
  );
});

test("Manatee ArcGIS fixture preserves strict parcel identity and shape", async () => {
  const parcel = await lookupManateeParcel(MANATEE_FIXTURE.query);
  assert.ok(parcel, "Manatee fixture did not resolve");
  assert.deepEqual(Object.keys(parcel).sort(), [
    "actualBillTotal",
    "actualBillYear",
    "justValue",
    "navCddName",
    "navLines",
    "parid",
    "situsAddress",
    "situsCity",
    "totalNonAdValorem",
  ]);
  assert.equal(parcel.situsAddress, MANATEE_FIXTURE.situsAddress);
  assert.equal(parcel.situsCity, MANATEE_FIXTURE.situsCity);
  assertPositiveParcelId(parcel.parid);
  assert.ok(Number.isFinite(parcel.justValue) && parcel.justValue >= 0);
  assert.ok(
    parcel.navCddName === null || typeof parcel.navCddName === "string",
  );
  assert.ok(Array.isArray(parcel.navLines));
  for (const line of parcel.navLines) {
    assert.deepEqual(Object.keys(line).sort(), ["amount", "authority"]);
    assert.equal(typeof line.authority, "string");
    assert.ok(Number.isFinite(line.amount) && line.amount > 0);
  }
  assert.ok(
    Number.isFinite(parcel.totalNonAdValorem) &&
      parcel.totalNonAdValorem >= 0,
  );
  assert.ok(
    parcel.actualBillYear === null ||
      (Number.isInteger(parcel.actualBillYear) &&
        parcel.actualBillYear > 2000),
  );
  assert.ok(
    parcel.actualBillTotal === null ||
      (Number.isFinite(parcel.actualBillTotal) &&
        parcel.actualBillTotal > 0),
  );
});

for (const fixture of BILL_FIXTURES) {
  const fetcher = fixture.firecrawl ? "Firecrawl TaxSys" : "direct collector";
  test(
    `${fixture.county}: production ${fetcher} bill matches the parcel and reconciles`,
    { timeout: 6 * 60_000, skip: fixture.firecrawl ? FIRECRAWL_SKIP : false },
    async () => {
      const identity = await resolveParcel(fixture.county, fixture.query, { skipCache: true });
      assert.equal(identity.status, "found", `${fixture.county} fixture parcel did not resolve`);
      assert.ok(identity.parcelId);
      assert.equal(normalized(identity.situsAddress ?? ""), normalized(fixture.situsAddress));
      // Pinellas races several parcel sources; the fastest may omit the city.
      // The street is still exact, and the Pinellas bill's own situs is checked below.
      if (fixture.county !== "pinellas" || identity.situsCity) {
        assert.equal(normalized(identity.situsCity ?? ""), normalized(fixture.situsCity));
      }

      // Same collector identifier selection as resolveCurrentTaxBill.
      const collectorParcel = ["hillsborough", "hernando"].includes(fixture.county)
        ? identity.folio
        : identity.parcelId;
      assert.ok(collectorParcel, "collector parcel identifier missing");
      if (fixture.county === "polk") assertPositiveParcelId(collectorParcel);

      const year = currentBillYear();
      const bill = await fetchOfficialBill(fixture.county, collectorParcel, year, undefined, fixture.query);
      assertOfficialBillShape(bill, fixture, year);
      if (fixture.county === "pinellas") {
        assert.equal(bill.situsAddress, fixture.situsAddress, "Pinellas bill situs must match the fixture");
        assert.ok(new URL(bill.url).searchParams.get("p"), "Pinellas bill URL must name the collector account");
      }
      console.log(
        `${fixture.county} ${year}: ad valorem ${bill.adValoremCents}c + non-ad valorem ${bill.navCents}c = ${bill.combinedCents}c (${bill.lines.length} lines)`,
      );
    },
  );
}
