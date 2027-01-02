/**
 * Hits the live Havo APIs the same way the native app does (no Origin header)
 * and prints a monthly cost for a known Florida address.
 *
 * Does not sign in, does not write purchase_scenarios, and does not call QuoteRush.
 */
import { calculateMonthlyCost, defaultHomeownersAnnual, FALLBACK_RATES } from "../src/calc";

const API = process.env.EXPO_PUBLIC_API_URL || "https://havofl.com";
const ADDRESS = process.env.HAVO_SMOKE_ADDRESS || "2910 W San Carlos St, Tampa, FL 33629";

async function json(path: string, init: RequestInit = {}, cookie?: string, guest?: string) {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "HavoMobileSmoke/0.1",
    ...(init.headers as Record<string, string> | undefined),
  };
  if (cookie) headers.Cookie = cookie;
  if (guest) headers["X-Havo-Guest-Quote"] = guest;
  const response = await fetch(`${API}${path}`, { ...init, headers });
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

async function main() {
  const start = await json("/api/anonymous-quote/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ quoteType: "purchase", address: ADDRESS }),
  });
  if (!start.response.ok) {
    throw new Error(`anonymous start failed: ${start.response.status} ${JSON.stringify(start.data)}`);
  }
  const cookie = start.response.headers.get("set-cookie")?.split(";")[0];
  const guest = typeof start.data.guestToken === "string" ? start.data.guestToken : undefined;

  const rates = await json("/api/mortgage-rates");
  const property = await json(
    "/api/zillow-property-lookup",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ addressOrUrl: ADDRESS }),
    },
    cookie,
    guest,
  );
  if (!property.response.ok) {
    throw new Error(`property lookup failed: ${property.response.status} ${JSON.stringify(property.data)}`);
  }
  const p = property.data.property ?? {};
  const price = Number(p.purchasePrice || p.listingPrice || p.zestimate || 350000);

  let flood = await json(`/api/flood-zone?address=${encodeURIComponent(ADDRESS)}`, {}, cookie, guest);
  for (let i = 0; i < 8 && flood.data.status === "checking"; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    flood = await json(`/api/flood-zone?address=${encodeURIComponent(ADDRESS)}`, {}, cookie, guest);
  }

  const tax = await json(
    "/api/property-tax/quick",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: ADDRESS, purchasePrice: price, isPrimaryResidence: true }),
    },
    cookie,
    guest,
  );
  if (!tax.response.ok) {
    throw new Error(`tax lookup failed: ${tax.response.status} ${JSON.stringify(tax.data)}`);
  }

  const annualHOIns = defaultHomeownersAnnual(price, p.yearBuilt, p.propertyType);
  const cost = calculateMonthlyCost({
    purchasePrice: price,
    downPaymentPct: 5,
    creditScore: 780,
    occupancy: "primary",
    baseRate: rates.data.conventional ?? FALLBACK_RATES.conventional,
    propertyType: p.propertyType,
    annualTaxes: Number(tax.data.annualTax) || 0,
    annualHOIns,
    annualFloodIns: flood.data.requiresFloodInsurance ? 2000 : 0,
    hoaMonthly: Number(p.hoaMonthly) || 0,
  });

  const summary = {
    address: p.address || ADDRESS,
    price,
    tax: tax.data.annualTax,
    taxStatus: tax.data.status,
    floodZone: flood.data.zone,
    rate: cost.interestRate,
    monthly: Math.round(cost.totalMonthly),
    breakdown: {
      pi: Math.round(cost.principalAndInterest),
      tax: Math.round(cost.monthlyTax),
      insurance: Math.round(cost.monthlyInsurance),
      flood: Math.round(cost.monthlyFlood),
      pmi: Math.round(cost.mortgageInsurance),
    },
  };
  console.log(JSON.stringify(summary, null, 2));
  if (!(summary.price > 0) || !(summary.monthly > 0) || !(Number(summary.tax) > 0)) {
    throw new Error("Smoke check did not return real estimate numbers.");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
