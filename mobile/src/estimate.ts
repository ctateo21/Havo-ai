import {
  getAmi,
  getFloodZone,
  getMortgageRates,
  getQuickTax,
  getSharedInsurance,
  lookupProperty,
  startAnonymousQuote,
} from "./api";
import {
  calculateMonthlyCost,
  defaultHomeownersAnnual,
  FALLBACK_RATES,
  isFloridaAddress,
  type MonthlyCostResult,
} from "./calc";

export interface HomeEstimate {
  address: string;
  price: number;
  propertyType: string;
  yearBuilt: number | null;
  hoaMonthly: number;
  photoUrl?: string;
  taxLabel?: string;
  taxStatus?: string;
  floodZone?: string | null;
  ratesSource?: string;
  cost: MonthlyCostResult;
  annualTaxes: number;
  annualHOIns: number;
  annualFloodIns: number;
}

export async function runHomeEstimate(address: string): Promise<HomeEstimate> {
  const trimmed = address.trim();
  if (!isFloridaAddress(trimmed)) {
    throw new Error("Havo currently estimates Florida homes only. Include FL in the address.");
  }
  await startAnonymousQuote(trimmed, "purchase");

  const [rates, property, flood, ami] = await Promise.all([
    getMortgageRates().catch(() => FALLBACK_RATES),
    lookupProperty(trimmed),
    getFloodZone(trimmed).catch(() => ({ zone: null, requiresFloodInsurance: false })),
    getAmi(trimmed),
  ]);

  const price = Number(
    property.purchasePrice || property.listingPrice || property.zestimate || property.estimatedHomeValue || 350000,
  );
  const propertyType = String(property.propertyType || "Single Family Residence");
  const yearBuilt = typeof property.yearBuilt === "number" ? property.yearBuilt : null;
  const hoaMonthly = Number(property.hoaMonthly) || 0;
  const photoUrl = Array.isArray(property.photos) ? property.photos[0] : undefined;

  const tax = await getQuickTax(trimmed, price, true);
  const annualTaxes = typeof tax.annualTax === "number" ? tax.annualTax : 0;

  const shared = await getSharedInsurance(trimmed, "primary").catch(() => null);
  const annualHOIns = shared?.annual ?? defaultHomeownersAnnual(price, yearBuilt, propertyType);
  const annualFloodIns = flood.requiresFloodInsurance ? 2000 : 0;
  const monthlyIncome = ami?.monthlyAMI ?? 8000;

  const cost = calculateMonthlyCost({
    purchasePrice: price,
    downPaymentPct: 5,
    creditScore: 780,
    occupancy: "primary",
    baseRate: rates.conventional ?? FALLBACK_RATES.conventional,
    monthlyIncome,
    annualAMI: ami?.annualAMI ?? null,
    propertyType,
    annualTaxes,
    annualHOIns,
    annualFloodIns,
    hoaMonthly,
    insuranceFromCarrier: !!shared,
  });

  return {
    address: property.address || trimmed,
    price,
    propertyType,
    yearBuilt,
    hoaMonthly,
    photoUrl,
    taxLabel: tax.label,
    taxStatus: tax.status,
    floodZone: flood.zone ?? null,
    ratesSource: "conventional" in rates ? "mortgagenewsdaily.com" : "fallback",
    cost,
    annualTaxes,
    annualHOIns,
    annualFloodIns,
  };
}
