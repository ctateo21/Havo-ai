/** Purchase-cost math ported from the Havo website estimate page so the
 *  native app matches the same monthly total for the same inputs. */

export const FALLBACK_RATES = {
  conventional: 6.82,
  fha: 6.17,
  va: 6.25,
};

export function calcPI(loanAmount: number, annualRatePct: number, termMonths = 360): number {
  if (loanAmount <= 0 || annualRatePct <= 0) return 0;
  const r = annualRatePct / 100 / 12;
  return (loanAmount * (r * Math.pow(1 + r, termMonths))) / (Math.pow(1 + r, termMonths) - 1);
}

export function creditAdjustment(score: number): number {
  if (score >= 780) return -0.1;
  if (score >= 760) return 0;
  if (score >= 740) return 0.05;
  if (score >= 720) return 0.2;
  if (score >= 700) return 0.3;
  if (score >= 680) return 0.55;
  if (score >= 660) return 0.75;
  if (score >= 640) return 1.0;
  return 1.5;
}

export function occupancyRateAdj(
  occupancy: "primary" | "secondary" | "investment",
  downPct: number,
): number {
  if (occupancy === "secondary") {
    if (downPct < 15) return 1.5;
    if (downPct < 20) return 1.0;
    if (downPct < 25) return 0.75;
    if (downPct < 35) return 0.5;
    return 0.25;
  }
  if (occupancy === "investment") {
    if (downPct < 25) return 1.0;
    if (downPct < 30) return 0.75;
    if (downPct < 35) return 0.5;
    return 0.25;
  }
  return 0;
}

export function amiDiscountPercent(monthlyIncome: number | null | undefined, annualAMI: number | null | undefined): number {
  if (!annualAMI || annualAMI <= 0 || !monthlyIncome || monthlyIncome <= 0) return 0;
  const pct = ((monthlyIncome * 12) / annualAMI) * 100;
  if (pct < 80) return 0.5;
  if (pct <= 100) return 0.25;
  return 0;
}

export function isCondo(propertyType?: string | null): boolean {
  return !!propertyType && propertyType.toLowerCase().includes("condo");
}

export function fullRate(opts: {
  base: number;
  score: number;
  occupancy: "primary" | "secondary" | "investment";
  downPct: number;
  loanType?: string;
  monthlyIncome?: number | null;
  annualAMI?: number | null;
  propertyType?: string | null;
}): number {
  const loanType = opts.loanType ?? "conventional";
  let rate = opts.base + creditAdjustment(opts.score) + occupancyRateAdj(opts.occupancy, opts.downPct);
  if (loanType === "conventional" || loanType === "jumbo" || loanType === "dscr") rate -= 0.1;
  if (loanType === "conventional" && opts.occupancy === "primary") {
    rate -= amiDiscountPercent(opts.monthlyIncome, opts.annualAMI);
  }
  if ((loanType === "conventional" || loanType === "jumbo") && isCondo(opts.propertyType)) {
    rate += 0.3;
  }
  return Math.round(rate * 1000) / 1000;
}

export function calcConventionalPMI(loanAmount: number, purchasePrice: number, creditScore: number): number {
  const ltv = loanAmount / purchasePrice;
  if (ltv <= 0.8) return 0;
  if (creditScore < 620) return 0;
  let annualFactor: number;
  if (creditScore >= 760) annualFactor = 0.0019;
  else if (creditScore >= 740) annualFactor = 0.0029;
  else if (creditScore >= 720) annualFactor = 0.0036;
  else if (creditScore >= 700) annualFactor = 0.0045;
  else if (creditScore >= 680) annualFactor = 0.0061;
  else if (creditScore >= 660) annualFactor = 0.0098;
  else if (creditScore >= 640) annualFactor = 0.0104;
  else annualFactor = 0.0117;
  return (loanAmount * annualFactor) / 12;
}

export function suppressSeparateFloodInsurance(propertyType: unknown): boolean {
  if (typeof propertyType !== "string") return false;
  const normalized = propertyType.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!normalized) return false;
  return (
    normalized.includes("condo") ||
    normalized.includes("townhome") ||
    normalized.includes("townhouse") ||
    normalized.includes("villa") ||
    normalized === "land" ||
    normalized === "lot" ||
    normalized.includes("vacantland") ||
    normalized.includes("vacantlot") ||
    normalized.includes("residentialland") ||
    normalized.includes("residentiallot")
  );
}

export function getBaselineHomeownersInsuranceRate(yearBuilt?: number | null, asOfYear = new Date().getFullYear()): number {
  const age =
    typeof yearBuilt === "number" && Number.isFinite(yearBuilt)
      ? Math.max(0, asOfYear - Math.round(yearBuilt))
      : null;
  if (age == null) return 0.0075;
  if (age < 5) return 0.004;
  if (age <= 10) return 0.005;
  if (age <= 20) return 0.0055;
  if (age <= 25) return 0.006;
  if (age <= 50) return 0.0075;
  return 0.009;
}

export function defaultHomeownersAnnual(price: number, yearBuilt?: number | null, propertyType?: string | null): number {
  const coverage = isCondo(propertyType) || (propertyType ?? "").toLowerCase().includes("townho")
    ? price * 0.5
    : price;
  return Math.round(coverage * getBaselineHomeownersInsuranceRate(yearBuilt));
}

export interface MonthlyCostInput {
  purchasePrice: number;
  downPaymentPct: number;
  creditScore: number;
  occupancy: "primary" | "secondary" | "investment";
  loanType?: string;
  baseRate: number;
  monthlyIncome?: number | null;
  annualAMI?: number | null;
  propertyType?: string | null;
  annualTaxes: number;
  annualHOIns: number;
  annualFloodIns: number;
  hoaMonthly: number;
  insuranceFromCarrier?: boolean;
}

export interface MonthlyCostResult {
  interestRate: number;
  loanAmount: number;
  downPayment: number;
  principalAndInterest: number;
  monthlyTax: number;
  monthlyInsurance: number;
  monthlyFlood: number;
  hoaMonthly: number;
  mortgageInsurance: number;
  totalMonthly: number;
  insuranceFromCarrier: boolean;
}

export function calculateMonthlyCost(input: MonthlyCostInput): MonthlyCostResult {
  const loanType = input.loanType ?? "conventional";
  const downPayment = input.purchasePrice * (input.downPaymentPct / 100);
  const loanAmount = input.purchasePrice - downPayment;
  const interestRate = fullRate({
    base: input.baseRate,
    score: input.creditScore,
    occupancy: input.occupancy,
    downPct: input.downPaymentPct,
    loanType,
    monthlyIncome: input.monthlyIncome,
    annualAMI: input.annualAMI,
    propertyType: input.propertyType,
  });
  const principalAndInterest = calcPI(loanAmount, interestRate);
  const monthlyTax = input.annualTaxes / 12;
  const monthlyInsurance = input.annualHOIns / 12;
  const floodAnnual = suppressSeparateFloodInsurance(input.propertyType) ? 0 : input.annualFloodIns;
  const monthlyFlood = floodAnnual / 12;
  const mortgageInsurance =
    loanType === "conventional" || loanType === "jumbo"
      ? calcConventionalPMI(loanAmount, input.purchasePrice, input.creditScore)
      : 0;
  const hoaMonthly = input.hoaMonthly || 0;
  const totalMonthly =
    principalAndInterest + monthlyTax + monthlyInsurance + monthlyFlood + hoaMonthly + mortgageInsurance;
  return {
    interestRate,
    loanAmount,
    downPayment,
    principalAndInterest,
    monthlyTax,
    monthlyInsurance,
    monthlyFlood,
    hoaMonthly,
    mortgageInsurance,
    totalMonthly,
    insuranceFromCarrier: !!input.insuranceFromCarrier,
  };
}

export function calculateMonthlyPayment(principal: number, annualRate: number, termYears: number): number {
  const monthlyRate = annualRate / 100 / 12;
  const numPayments = termYears * 12;
  if (principal <= 0 || termYears <= 0) return 0;
  if (monthlyRate === 0) return principal / numPayments;
  return (principal * monthlyRate * Math.pow(1 + monthlyRate, numPayments)) / (Math.pow(1 + monthlyRate, numPayments) - 1);
}

export function calculateRefinance(input: {
  appraisedValue: number;
  loanBalance: number;
  currentInterestRate: number;
  newInterestRate: number;
  currentTermRemainingYears: number;
  newLoanTermYears: number;
  closingCostsPercent: number;
  closingCostsFixed: number;
}) {
  const percentCosts = (input.loanBalance * input.closingCostsPercent) / 100;
  const totalClosingCosts = percentCosts + input.closingCostsFixed;
  const monthlyPaymentCurrent = calculateMonthlyPayment(
    input.loanBalance,
    input.currentInterestRate,
    input.currentTermRemainingYears,
  );
  const monthlyPaymentNew = calculateMonthlyPayment(
    input.loanBalance,
    input.newInterestRate,
    input.newLoanTermYears,
  );
  const monthlySavings = monthlyPaymentCurrent - monthlyPaymentNew;
  const breakEvenMonths = monthlySavings > 0 ? Math.ceil(totalClosingCosts / monthlySavings) : 0;
  return {
    totalClosingCosts,
    monthlyPaymentCurrent,
    monthlyPaymentNew,
    monthlySavings,
    breakEvenMonths,
    ltvRatio: input.appraisedValue > 0 ? (input.loanBalance / input.appraisedValue) * 100 : 0,
  };
}

export function formatMoney(amount: number, digits = 0): string {
  if (!Number.isFinite(amount)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount);
}

export function isFloridaAddress(address: string): boolean {
  return /\b(FL|Florida)\b/i.test(address);
}
