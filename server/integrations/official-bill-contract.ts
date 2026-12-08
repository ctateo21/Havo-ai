/**
 * Checks used by the live county-tax contract test
 * (scripts/county-tax-live-contract.test.ts). They have no production
 * caller and do not change how bills are read or shown.
 *
 * The contract fixtures are ordinary taxable homes, so a $0 or missing ad
 * valorem tax means the reader or the fixture is wrong, not that the parcel
 * is exempt. Non-ad valorem assessments may legitimately be $0.
 */
import type { OfficialBill } from "./official-county-bills";

type BillTotals = Pick<OfficialBill, "adValoremCents" | "navCents" | "combinedCents" | "lines">;

function isCents(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/** True when the ad valorem tax is missing, not whole cents, or zero. */
export function isZeroAdValorem(bill: Partial<BillTotals>): boolean {
  return !isCents(bill.adValoremCents) || bill.adValoremCents === 0;
}

/** Throws unless the bill is a reconciled, taxable bill. */
export function assertTaxableBill(bill: Partial<BillTotals>, label = "bill"): void {
  for (const key of ["adValoremCents", "navCents", "combinedCents"] as const) {
    if (!isCents(bill[key])) throw new Error(`${label}: ${key} must be present as non-negative integer cents`);
  }
  const { adValoremCents, navCents, combinedCents } = bill as BillTotals;
  if (isZeroAdValorem(bill)) throw new Error(`${label}: ad valorem tax is $0; the fixture must be a taxable parcel`);
  if (combinedCents <= 0) throw new Error(`${label}: combined total must be greater than $0`);
  if (adValoremCents + navCents !== combinedCents) {
    throw new Error(`${label}: ad valorem + non-ad valorem must equal the combined total`);
  }
  if (!Array.isArray(bill.lines)) throw new Error(`${label}: assessment lines missing`);
  for (const line of bill.lines) {
    if (typeof line?.name !== "string" || !line.name.trim()) throw new Error(`${label}: assessment line must be named`);
    if (!Number.isFinite(line.amount) || line.amount < 0) throw new Error(`${label}: assessment line must be a non-negative amount`);
  }
  if (Math.round(bill.lines.reduce((sum, line) => sum + line.amount, 0) * 100) !== navCents) {
    throw new Error(`${label}: assessment lines must add up to the non-ad valorem total`);
  }
}
