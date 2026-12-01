import assert from "node:assert/strict";
import { test } from "node:test";
import {
  resolveCurrentTaxBill,
  type CurrentTaxBillOptions,
} from "./current-tax-bill";
import type {
  CountySlug,
  ParcelIdentity,
} from "./parcel-resolver";
import { composeOfficialTax } from "../../shared/official-tax";

const NOW = new Date("2026-11-24T12:00:00.000Z");

function found(
  county: CountySlug,
  parcelId = "123456789",
  folio: string | null = null,
): ParcelIdentity {
  return {
    status: "found",
    county,
    parcelId,
    folio,
    situsAddress: "100 MAIN ST",
    situsCity: county === "pasco" ? "WESLEY CHAPEL" : county.toUpperCase(),
    source: "test-fixture",
  } as ParcelIdentity;
}

type OfficialFn = NonNullable<CurrentTaxBillOptions["officialParcelTaxFn"]>;

function officialBill(adValorem: number, nonAdValorem: number) {
  const source = {
    name: "County Tax Collector official 2026 bill",
    url: "https://county.example/bill",
    fetchedAt: NOW.toISOString(),
    taxYear: 2026,
    parcelId: "123456789",
  };
  const breakdown = composeOfficialTax(
    { cents: adValorem, source },
    { cents: nonAdValorem, source, lines: [] },
  );
  breakdown.total.source = source;
  return breakdown;
}

test("current bill returns the official gross bill for the verified parcel", async () => {
  const calls: Parameters<OfficialFn>[] = [];
  const result = await resolveCurrentTaxBill(
    "100 Main St, Sarasota, FL 34236",
    NOW,
    {
      resolveParcelFn: async (county) => found(county),
      officialParcelTaxFn: (async (...args: Parameters<OfficialFn>) => {
        calls.push(args);
        return officialBill(410_025, 72_550);
      }) as OfficialFn,
    },
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], [{
    county: "sarasota",
    parcelId: "123456789",
    address: "100 Main St, Sarasota, FL 34236",
    purchasePrice: 0,
    homestead: false,
    taxYear: 2026,
  }, true]);
  assert.equal(result.state, "ready");
  if (result.state !== "ready") return;
  assert.equal(result.annualTax, 4_825.75);
  assert.equal(result.monthlyTax, 402.15);
  assert.equal(result.adValoremTax, 4_100.25);
  assert.equal(result.nonAdValoremTax, 725.5);
  assert.equal(result.taxYear, 2026);
  assert.equal(result.source, "tax-collector-bill-scrape");
  assert.equal(result.sourceLabel, "County Tax Collector official 2026 bill");
  assert.equal(result.parcelId, "123456789");
  assert.doesNotMatch(JSON.stringify(result), /APIFY/i);
});

test("Hillsborough sends the collector folio, not the appraiser PIN", async () => {
  let parcelSent = "";
  const result = await resolveCurrentTaxBill(
    "100 Main St, Tampa, FL 33602",
    NOW,
    {
      resolveParcelFn: async () => found("hillsborough", "1829244ZI000073000000A", "1935570000"),
      officialParcelTaxFn: (async (input: Parameters<OfficialFn>[0]) => {
        parcelSent = input.parcelId;
        return officialBill(100_000, 0);
      }) as OfficialFn,
    },
  );
  assert.equal(parcelSent, "1935570000");
  assert.equal(result.state, "ready");
  if (result.state === "ready") assert.equal(result.parcelId, "1935570000");
});

test("an unavailable official bill is returned for manual entry with its reason", async () => {
  const result = await resolveCurrentTaxBill(
    "100 Main St, Naples, FL 34102",
    NOW,
    {
      resolveParcelFn: async (county) => found(county),
      officialParcelTaxFn: (async () => composeOfficialTax(
        { cents: null, reason: "Firecrawl busy" },
        { cents: null, reason: "Firecrawl busy" },
      )) as OfficialFn,
    },
  );
  assert.equal(result.state, "unavailable");
  if (result.state !== "unavailable") return;
  assert.equal(result.manualEntryRequired, true);
  assert.equal(result.reason, "Firecrawl busy; Firecrawl busy");
  assert.equal(result.operationalError, undefined);
});

test("ambiguous ZIP tries strict county candidates until one resolves", async () => {
  const calls: CountySlug[] = [];
  const result = await resolveCurrentTaxBill(
    "100 Main St, Wesley Chapel, FL 33544",
    NOW,
    {
      resolveParcelFn: async (county) => {
        calls.push(county);
        return county === "pasco"
          ? found("pasco")
          : { status: "not_found", county } as ParcelIdentity;
      },
      officialParcelTaxFn: (async () => officialBill(300_000, 0)) as OfficialFn,
    },
  );
  assert.ok(calls.length >= 2);
  assert.equal(calls.at(-1), "pasco");
  assert.equal(result.state, "ready");
  if (result.state === "ready") assert.equal(result.county, "pasco");
});

test("no verified parcel never reaches the official bill fetcher", async () => {
  let billCalls = 0;
  const result = await resolveCurrentTaxBill(
    "100 Main St, Sarasota, FL 34236",
    NOW,
    {
      resolveParcelFn: async (county) => ({ status: "not_found", county }) as ParcelIdentity,
      officialParcelTaxFn: (async () => { billCalls++; return officialBill(1, 1); }) as OfficialFn,
    },
  );
  assert.equal(billCalls, 0);
  assert.equal(result.state, "unavailable");
  if (result.state === "unavailable") assert.equal(result.reason, "parcel-not-found");
});
