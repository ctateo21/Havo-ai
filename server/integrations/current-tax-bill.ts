/**
 * Authoritative current-owner annual property-tax bill lookup.
 *
 * This service is intentionally address-only and never receives or uses a
 * purchase price. After a verified parcel match, every county goes through
 * the official pipeline (officialParcelTax -> fetchOfficialBill): Pinellas,
 * Polk and Manatee read their collector sites over direct HTTP, and the
 * TaxSys counties are read from county-taxes.net through Firecrawl.
 */
import {
  identifyCountyCandidatesFromAddress,
  resolveParcel,
  type CountySlug,
  type ParcelIdentity,
} from "./parcel-resolver";
import type { OfficialTaxBreakdown } from "../../shared/official-tax";
import type { officialParcelTax } from "./official-tax-pipeline";

export type CurrentTaxBillResponse =
  | {
      state: "ready";
      annualTax: number;
      monthlyTax: number;
      taxYear: number;
      adValoremTax?: number;
      nonAdValoremTax?: number;
      source: "tax-collector-bill-scrape" | "user-provided";
      sourceLabel?: string;
      county: string;
      parcelId: string;
      breakdown?: OfficialTaxBreakdown;
    }
  | {
      state: "pending";
      county: string;
      source: "tax-collector-bill-scrape";
    }
  | {
      state: "unavailable";
      manualEntryRequired: true;
      county?: string;
      reason: string;
      operationalError?: string;
      breakdown?: OfficialTaxBreakdown;
    };

async function resolveVerifiedIdentity(
  address: string,
  resolveParcelFn: typeof resolveParcel = resolveParcel,
): Promise<ParcelIdentity | null> {
  const candidates = identifyCountyCandidatesFromAddress(address);
  for (const county of candidates) {
    try {
      const identity = await resolveParcelFn(county, address);
      if (identity.status === "found" && identity.parcelId) return identity;
    } catch (error: any) {
      console.error(
        `[current-bill] ${county} parcel lookup failed:`,
        error?.message,
      );
    }
  }
  return null;
}

export interface CurrentTaxBillOptions {
  /** Test seams only; production passes no options. */
  resolveParcelFn?: typeof resolveParcel;
  officialParcelTaxFn?: typeof officialParcelTax;
}

export async function resolveCurrentTaxBill(
  address: string,
  now: Date = new Date(),
  options: CurrentTaxBillOptions = {},
): Promise<CurrentTaxBillResponse> {
  const candidates = identifyCountyCandidatesFromAddress(address);
  if (!candidates.length) {
    return {
      state: "unavailable",
      manualEntryRequired: true,
      reason: "county-not-supported",
    };
  }

  const identity = await resolveVerifiedIdentity(
    address,
    options.resolveParcelFn,
  );
  if (!identity?.parcelId) {
    return {
      state: "unavailable",
      manualEntryRequired: true,
      county: candidates.length === 1 ? candidates[0] : undefined,
      reason: "parcel-not-found",
    };
  }
  const { county, parcelId } = identity;
  const officialParcelTax = options.officialParcelTaxFn ?? (await import("./official-tax-pipeline")).officialParcelTax;
  const { currentBillYear } = await import("./official-tax-cache");
  const collectorParcel = ["hillsborough","hernando"].includes(county) ? identity.folio : parcelId;
  if (!collectorParcel) return {state:"unavailable",manualEntryRequired:true,county,reason:"Collector parcel identifier missing"};
  const breakdown = await officialParcelTax({county,parcelId:collectorParcel,address,purchasePrice:0,homestead:false,taxYear:currentBillYear(now)},true);
  if (breakdown.total.cents === null) return {state:"unavailable",manualEntryRequired:true,county,reason:breakdown.total.reason || "Current official bill unavailable",breakdown};
  return {state:"ready",county,parcelId:collectorParcel,taxYear:currentBillYear(now),
    annualTax:breakdown.total.cents/100,monthlyTax:Math.round(breakdown.total.cents/12)/100,
    adValoremTax:breakdown.adValorem.cents!/100,nonAdValoremTax:breakdown.nonAdValorem.cents!/100,
    source:"tax-collector-bill-scrape",sourceLabel:breakdown.total.source?.name,breakdown};
}
