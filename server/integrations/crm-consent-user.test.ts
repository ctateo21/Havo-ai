import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCrmConsent, type ConsentStore } from "./crm-consent-gate";

function store(byUser: { consent: boolean; recorded_at: string }[] | "error", byPhone: { consent: boolean; recorded_at: string }[] = []) {
  const calls: string[] = [];
  const value: ConsentStore = {
    latestLeadConsent: async () => { calls.push("lead"); return { data: [], error: null }; },
    latestAccountConsent: async () => { calls.push("phone"); return { data: byPhone, error: null }; },
    latestAccountConsentByUser: async () => {
      calls.push("user");
      return byUser === "error" ? { data: null, error: new Error("down") } : { data: byUser, error: null };
    },
  };
  return { value, calls };
}

test("an account with no phone uses its own consent record", async () => {
  const yes = store([{ consent: true, recorded_at: "2026-12-15T00:00:00Z" }]);
  assert.equal(await checkCrmConsent(yes.value, "", "user-1"), "allowed");
  assert.deepEqual(yes.calls, ["user"]);
  const no = store([{ consent: false, recorded_at: "2026-12-15T00:00:00Z" }]);
  assert.equal(await checkCrmConsent(no.value, "", "user-1"), "no_consent");
  assert.equal(await checkCrmConsent(store([]).value, "", "user-1"), "no_consent");
  assert.equal(await checkCrmConsent(store("error").value, "", "user-1"), "unavailable");
});

test("the newest account consent wins when there are several", async () => {
  const s = store([
    { consent: true, recorded_at: "2026-12-01T00:00:00Z" },
    { consent: false, recorded_at: "2026-12-10T00:00:00Z" },
  ]);
  assert.equal(await checkCrmConsent(s.value, "", "user-1"), "no_consent");
});

test("with a phone, the phone-based check is unchanged and the user lookup is not used", async () => {
  const s = store([{ consent: true, recorded_at: "2026-12-15T00:00:00Z" }], [{ consent: false, recorded_at: "2026-12-15T00:00:00Z" }]);
  assert.equal(await checkCrmConsent(s.value, "5555550100", "user-1"), "no_consent");
  assert.deepEqual(s.calls.sort(), ["lead", "phone"]);
});
