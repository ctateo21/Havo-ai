import assert from "node:assert/strict";
import { test } from "node:test";
import { assertTaxableBill, isZeroAdValorem } from "./official-bill-contract";

const taxable = {
  adValoremCents: 115667,
  navCents: 42759,
  combinedCents: 158426,
  lines: [{ name: "Fire District", amount: 427.59 }],
};

test("accepts a reconciled taxable bill", () => {
  assert.equal(isZeroAdValorem(taxable), false);
  assert.doesNotThrow(() => assertTaxableBill(taxable));
});

test("accepts a taxable bill with no non-ad valorem assessments", () => {
  assert.doesNotThrow(() => assertTaxableBill({ adValoremCents: 165552, navCents: 0, combinedCents: 165552, lines: [] }));
});

test("rejects $0 ad valorem even when assessments are charged", () => {
  const exempt = { adValoremCents: 0, navCents: 511997, combinedCents: 511997, lines: [{ name: "Stormwater", amount: 5119.97 }] };
  assert.equal(isZeroAdValorem(exempt), true);
  assert.throws(() => assertTaxableBill(exempt, "lee"), /lee: ad valorem tax is \$0/);
});

test("rejects an all-zero bill", () => {
  assert.throws(
    () => assertTaxableBill({ adValoremCents: 0, navCents: 0, combinedCents: 0, lines: [] }),
    /ad valorem tax is \$0/,
  );
});

test("rejects missing, fractional or negative amounts", () => {
  const { adValoremCents: _omit, ...missing } = taxable;
  assert.equal(isZeroAdValorem(missing), true);
  assert.throws(() => assertTaxableBill(missing), /adValoremCents must be present/);
  assert.throws(() => assertTaxableBill({ ...taxable, navCents: undefined as unknown as number }), /navCents must be present/);
  assert.throws(() => assertTaxableBill({ ...taxable, adValoremCents: 1156.67 }), /adValoremCents must be present/);
  assert.throws(() => assertTaxableBill({ ...taxable, combinedCents: -1 }), /combinedCents must be present/);
});

test("rejects totals that do not reconcile", () => {
  assert.throws(() => assertTaxableBill({ ...taxable, combinedCents: 158425 }), /must equal the combined total/);
  assert.throws(
    () => assertTaxableBill({ ...taxable, lines: [{ name: "Fire District", amount: 427.58 }] }),
    /must add up to the non-ad valorem total/,
  );
  assert.throws(() => assertTaxableBill({ ...taxable, lines: [{ name: " ", amount: 427.59 }] }), /must be named/);
});
