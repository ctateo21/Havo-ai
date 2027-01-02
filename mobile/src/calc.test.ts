import test from "node:test";
import assert from "node:assert/strict";
import {
  calcPI,
  calculateMonthlyCost,
  calculateRefinance,
  defaultHomeownersAnnual,
  fullRate,
  isFloridaAddress,
} from "./calc";

test("principal and interest matches the website amortization formula", () => {
  const pi = calcPI(332500, 7.22);
  assert.ok(pi > 2200 && pi < 2400);
  const monthlyRate = 0.0722 / 12;
  const expected = 332500 * (monthlyRate * Math.pow(1 + monthlyRate, 360)) / (Math.pow(1 + monthlyRate, 360) - 1);
  assert.equal(Math.round(pi * 100) / 100, Math.round(expected * 100) / 100);
});

test("conventional 780 FICO primary rate applies website adjustments", () => {
  const rate = fullRate({
    base: 7.42,
    score: 780,
    occupancy: "primary",
    downPct: 5,
    loanType: "conventional",
    monthlyIncome: 8000,
    annualAMI: 90000,
  });
  // 7.42 - 0.10 credit - 0.10 conventional concession - 0 AMI (income above AMI)
  assert.equal(rate, 7.22);
});

test("monthly total is mortgage + tax + insurance + flood + PMI", () => {
  const result = calculateMonthlyCost({
    purchasePrice: 488000,
    downPaymentPct: 5,
    creditScore: 780,
    occupancy: "primary",
    baseRate: 7.42,
    monthlyIncome: 12000,
    annualAMI: 80000,
    propertyType: "Single Family",
    annualTaxes: 7357.79,
    annualHOIns: 4392,
    annualFloodIns: 0,
    hoaMonthly: 0,
  });
  assert.ok(result.principalAndInterest > 0);
  assert.equal(Math.round(result.monthlyTax * 100) / 100, Math.round((7357.79 / 12) * 100) / 100);
  assert.equal(result.monthlyFlood, 0);
  assert.ok(result.mortgageInsurance > 0);
  const sum =
    result.principalAndInterest +
    result.monthlyTax +
    result.monthlyInsurance +
    result.monthlyFlood +
    result.hoaMonthly +
    result.mortgageInsurance;
  assert.equal(Math.round(result.totalMonthly * 100) / 100, Math.round(sum * 100) / 100);
});

test("older homes use the website age-based insurance baseline", () => {
  assert.equal(defaultHomeownersAnnual(488000, 1953, "Single Family"), Math.round(488000 * 0.009));
});

test("refinance savings use the same payment formula as the website", () => {
  const result = calculateRefinance({
    appraisedValue: 500000,
    loanBalance: 350000,
    currentInterestRate: 7.5,
    newInterestRate: 6.5,
    currentTermRemainingYears: 27,
    newLoanTermYears: 30,
    closingCostsPercent: 2,
    closingCostsFixed: 2000,
  });
  assert.ok(result.monthlyPaymentCurrent > result.monthlyPaymentNew);
  assert.ok(result.monthlySavings > 0);
  assert.ok(result.breakEvenMonths > 0);
});

test("Florida address detection", () => {
  assert.equal(isFloridaAddress("2910 W San Carlos St, Tampa, FL 33629"), true);
  assert.equal(isFloridaAddress("123 Main St, Atlanta, GA 30301"), false);
});
