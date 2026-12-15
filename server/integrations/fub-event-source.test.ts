import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { checkCrmConsent } from "./crm-consent-gate";

const routes = readFileSync("server/routes.ts", "utf8");
const sourceFile = ts.createSourceFile("routes.ts", routes, ts.ScriptTarget.Latest, true);
let helper: ts.FunctionDeclaration | undefined;
const overrides: Array<{ source: string; position: number }> = [];
function visit(node: ts.Node) {
  if (ts.isFunctionDeclaration(node) && node.name?.text === "createFollowUpBossContact") {
    helper = node;
  }
  if (ts.isCallExpression(node) && node.expression.getText(sourceFile) === "createFollowUpBossContact") {
    const argument = node.arguments[0];
    if (argument && ts.isObjectLiteralExpression(argument)) {
      for (const property of argument.properties) {
        if (ts.isPropertyAssignment(property) && property.name.getText(sourceFile) === "source") {
          assert.ok(ts.isStringLiteral(property.initializer));
          overrides.push({ source: property.initializer.text, position: node.getStart(sourceFile) });
        }
      }
    }
  }
  ts.forEachChild(node, visit);
}
visit(sourceFile);
assert.ok(helper);
const helperJs = ts.transpileModule(helper.getText(sourceFile), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;

test("FUB event source override leaves defaults and event type unchanged", async () => {
  const events: Array<Record<string, unknown>> = [];
  // Exercise the real helper without loading routes, starting jobs, accessing
  // credentials, or making any network requests.
  const send = new Function(
    "process", "console", "fetch", "FUB_AGENT_IDS", "normalizePhoneDigits",
    "formatReferralBlock", "findFubPersonByEmail", "fubHeaders", "formatPhoneDisplay",
    "supabaseAdmin", "checkCrmConsent",
    `${helperJs}; return createFollowUpBossContact;`,
  )(
    { env: { FOLLOWUPBOSS_API_KEY: "mock-only" } },
    { log() {}, warn() {}, error() {} },
    async (url: string, options: RequestInit) => {
      if (url.endsWith("/events")) events.push(JSON.parse(String(options.body)));
      return new Response(JSON.stringify({ id: 101 }), { status: 200 });
    },
    {}, (phone: string) => phone, () => "", async () => null,
    () => ({}), (phone: string) => phone,
    {from(){const q:any={select(){return q;},eq(){return q;},in(){return q;},order(){return q;},limit:async()=>({data:[{marketing_consent:true,consent:true,consent_at:"2026-11-12",recorded_at:"2026-11-12"}],error:null})};return q;}},
    checkCrmConsent,
  );
  const input = {
    firstName: "Test", lastName: "Only", email: "test@example.com", phone: "",
  };
  await send(input);
  await send({ ...input, source: "havofl.com - INSURANCE LIVE QUOTE" });
  assert.equal(events[0].source, "Tateo & Co Website");
  assert.equal(events[1].source, "havofl.com - INSURANCE LIVE QUOTE");
  assert.equal(events[0].type, "Property Inquiry");
  assert.equal(events[1].type, "Property Inquiry");
});

test("paid quote dispatch is durable rather than an inline CRM contact call", () => {
  // Two literal overrides: the live-quote dispatch and the account sign-up.
  assert.deepEqual(overrides.map(o => o.source).sort(), ["havofl.com - ACCOUNT SIGNUP", "havofl.com - INSURANCE LIVE QUOTE"]);
  assert.match(routes,/await enqueueInsuranceImport/);
});
test("a new contact carries its sign-up tags and needs no phone", async () => {
  const events: Array<Record<string, any>> = [];
  const send = new Function(
    "process", "console", "fetch", "FUB_AGENT_IDS", "normalizePhoneDigits",
    "formatReferralBlock", "findFubPersonByEmail", "fubHeaders", "formatPhoneDisplay",
    "supabaseAdmin", "checkCrmConsent",
    `${helperJs}; return createFollowUpBossContact;`,
  )(
    { env: { FOLLOWUPBOSS_API_KEY: "mock-only" } },
    { log() {}, warn() {}, error() {} },
    async (url: string, options: RequestInit) => {
      if (url.endsWith("/events")) events.push(JSON.parse(String(options.body)));
      return new Response(JSON.stringify({ id: 102 }), { status: 200 });
    },
    {}, (phone: string) => phone, () => "", async () => null,
    () => ({}), (phone: string) => phone,
    {from(){const q:any={select(){return q;},eq(){return q;},in(){return q;},order(){return q;},limit:async()=>({data:[{consent:true,recorded_at:"2026-12-15"}],error:null})};return q;}},
    checkCrmConsent,
  );
  await send({
    firstName: "Test", lastName: "Only", email: "signup@example.test", phone: "",
    source: "havofl.com - ACCOUNT SIGNUP", consentUserId: "00000000-0000-4000-8000-000000000001",
    tags: ["Havo Signup", "Havo source: tiktok"],
  });
  assert.equal(events.length, 1);
  assert.equal(events[0].source, "havofl.com - ACCOUNT SIGNUP");
  assert.deepEqual(events[0].person.tags, ["Havo Signup", "Havo source: tiktok"]);
  assert.equal(events[0].person.phone, undefined);
});
