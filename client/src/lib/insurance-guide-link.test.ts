import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  HAVO_INSURANCE_GUIDE_LABEL,
  HAVO_INSURANCE_GUIDE_PATH,
} from "../components/insurance/insurance-guide-link";

const read = (relative: string) =>
  readFileSync(new URL(relative, import.meta.url), "utf8");

test("Havo insurance guide path points at the Education insurance section", () => {
  assert.equal(HAVO_INSURANCE_GUIDE_PATH, "/education#florida-homeowners-insurance-cost");
  assert.equal(HAVO_INSURANCE_GUIDE_LABEL, "Florida Homeowners Insurance Guide");
});

test("active insurance pages import the Havo guide link", () => {
  const insurance = read("../pages/insurance.tsx");
  const estimate = read("../pages/estimate.tsx");
  const cashBuy = read("../pages/cash-buy.tsx");
  const results = read("../components/insurance/insurance-results.tsx");
  const app = read("../App.tsx");

  for (const source of [insurance, estimate, cashBuy]) {
    assert.match(source, /InsuranceGuideLink/);
    assert.doesNotMatch(source, /tateoco\.com\/florida-homeowners-insurance-guide/);
  }

  assert.match(insurance, /from "@\/components\/insurance\/insurance-guide-link"/);
  assert.match(insurance, /const estimateDisclaimer[\s\S]*<InsuranceGuideLink \/>[\s\S]*Tateo Insurance Corp/);
  assert.match(insurance, /Real-time carrier rates via Tateo &amp; Co/);
  assert.match(insurance, /mailto:christian@tateoco\.com\?subject=/);

  // The old results card is not mounted by any route; the live workspace is.
  assert.doesNotMatch(app, /insurance-results/);
  assert.match(results, /HAVO_INSURANCE_GUIDE_PATH/);
  assert.doesNotMatch(results, /tateoco\.com\/florida-homeowners-insurance-guide/);
});
