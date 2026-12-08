import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { composeOfficialTax } from "../../shared/official-tax";
import { officialTaxExpiry } from "./official-tax-cache";
import { calculateCollierPurchaseAdValorem } from "../../shared/collier-property-tax";
import { hcpaOfficialLowEndAdValorem } from "./hillsborough-estimator";
import { parseCountyBill, parseCollectorHtml, assertRealEstateAccount } from "./official-county-bills";
import { load } from "cheerio";
import { moneyCents } from "./county-tax-http";

test("county composition uses estimator AV plus collector NAV, in integer cents", () => {
  for(const [av,nav,total] of [[923659,28477,952136],[498848,435804,934652],[460100,96366,556466],[427409,37641,465050],[637000,26977,663977],[671400,26977,698377]]) {
    assert.equal(composeOfficialTax({cents:av},{cents:nav}).total.cents,total);
  }
  assert.equal(composeOfficialTax({cents:100},{cents:null,reason:"Bill missing"}).total.cents,null);
  assert.equal(composeOfficialTax({cents:null,reason:"Estimator unavailable"},{cents:0}).total.cents,null);
  assert.equal(composeOfficialTax({cents:100},{cents:0}).total.cents,100);
});
test("Collier supplied four known answers match its flat exemptions and floor", () => {
  const rates = {county:4.8052,school:4.147,municipal:0,other:0};
  for(const [price,hx,expected] of [[750000,false,6714],[750000,true,6370],[400000,false,3580],[400000,true,3236]] as const)
    assert.equal(calculateCollierPurchaseAdValorem(price,hx,rates),expected);
});
test("Hillsborough supplied low-end known answer", () => {
  assert.equal(hcpaOfficialLowEndAdValorem({purchasePrice:600000,homestead:true,schoolMills:6.334,nonSchoolMills:13.4013}),9236.59);
});
test("official cache expiry is strictly the next November 1 midnight Eastern", () => {
  assert.equal(officialTaxExpiry(new Date("2026-11-01T03:59:59Z")).toISOString(),"2026-11-01T04:00:00.000Z");
  assert.equal(officialTaxExpiry(new Date("2026-11-01T04:00:00Z")).toISOString(),"2027-11-01T04:00:00.000Z");
  assert.equal(officialTaxExpiry(new Date("2027-03-14T07:00:00Z")).toISOString(),"2027-11-01T04:00:00.000Z");
});
test("county money rejects missing values and retains cents", () => {
  assert.equal(moneyCents("$1,234.56"),123456);
  for(const bad of ["","Unavailable","-1","NaN"]) assert.throws(()=>moneyCents(bad));
});
test("captured Collier bill uses gross taxes, not November amount due", () => {
  const md = readFileSync("test/fixtures/estimators/collier-2026-bill-taxes.md","utf8");
  const bill = parseCountyBill(md,2026);
  assert.deepEqual([bill.adValoremCents,bill.navCents,bill.combinedCents],[472908,26977,499885]);
  assert.throws(()=>parseCountyBill(md.replace("Combined taxes and assessments: $4,998.85","Combined taxes and assessments: $4,798.90"),2026));
  assert.throws(()=>parseCountyBill(md,2027));
});
test("tangible accounts cannot become real-estate bills", () => {
  const root="https://county-taxes.net/fl-lee/property-tax/";
  assert.throws(()=>assertRealEstateAccount(root+Buffer.from("lee:tangible:123").toString("base64"),"lee"));
  assert.throws(()=>assertRealEstateAccount(root+Buffer.from("collier:real_estate:123").toString("base64"),"lee"));
  assert.doesNotThrow(()=>assertRealEstateAccount(root+Buffer.from("lee:real_estate:123").toString("base64"),"lee"));
});
test("captured direct collector bills match the supplied 2026 gross totals", () => {
  for(const [county,av,nav,total] of [["pinellas",452107,0,452107],["polk",382818,0,382818],["manatee",273698,174356,448054]] as const) {
    const html=readFileSync(`test/fixtures/estimators/${county}-2026-bill-taxes.html`,"utf8");
    const result=parseCollectorHtml(html,2026);
    assert.deepEqual([result.adValoremCents,result.navCents,result.combinedCents],[av,nav,total]);
  }
});
test("a paid Phenix bill still reports charged gross taxes, not zero due", () => {
  const $=load(readFileSync("test/fixtures/estimators/pinellas-2026-bill-taxes.html","utf8"));
  $('[id$="_tpTaxes_TaxesGrid"] tr').each((_,el)=>{
    const cells=$(el).find("td"); if(cells.length>=5) {cells.eq(3).text(cells.eq(2).text());cells.eq(4).text("$0.00");}
  });
  assert.equal(parseCollectorHtml($.html(),2026).combinedCents,452107);
});
const manateeBill = () => readFileSync("test/fixtures/estimators/manatee-2026-bill-taxes.html", "utf8");
/** The captured bill as it looks for a parcel with no assessments: no #currentTableObject3. */
function manateeWithoutAssessments(totals: { nav?: string | null; combined?: string | null } = {}): string {
  const $ = load(manateeBill());
  $("#currentTableObject3").remove();
  $("p").each((_, el) => {
    const text = $(el).text();
    if (/TOTAL NON-AD VALOREM/i.test(text)) totals.nav === null ? $(el).remove() : $(el).text(`TOTAL NON-AD VALOREM ASSESSMENTS: ${totals.nav ?? "$0.00"}`);
    if (/COMBINED TAXES/i.test(text)) totals.combined === null ? $(el).remove() : $(el).text(`COMBINED TAXES AND ASSESSMENTS: ${totals.combined ?? "$2,736.98"}`);
  });
  return $.html();
}
test("Manatee bill with assessments reads its lines and gross totals", () => {
  const bill = parseCollectorHtml(manateeBill(), 2026);
  assert.deepEqual([bill.adValoremCents, bill.navCents, bill.combinedCents], [273698, 174356, 448054]);
  assert.ok(bill.lines.length > 0);
  assert.equal(Math.round(bill.lines.reduce((s, l) => s + l.amount, 0) * 100), 174356);
});
test("Manatee bill without an assessments table reads ad valorem with $0 assessments", () => {
  for (const html of [manateeWithoutAssessments(), manateeWithoutAssessments({ nav: null, combined: null })]) {
    const bill = parseCollectorHtml(html, 2026);
    assert.deepEqual([bill.adValoremCents, bill.navCents, bill.combinedCents, bill.lines], [273698, 0, 273698, []]);
  }
});
test("Manatee totals that are missing or do not reconcile are still rejected", () => {
  assert.throws(() => parseCollectorHtml(manateeWithoutAssessments({ combined: "$2,736.99" }), 2026), /do not reconcile/);
  assert.throws(() => parseCollectorHtml(manateeWithoutAssessments({ nav: "$10.00", combined: "$2,746.98" }), 2026), /assessment lines missing/);
  assert.throws(() => parseCollectorHtml(manateeBill().replace(/TOTAL AD VALOREM TAXES:[^<]*/, ""), 2026));
  assert.throws(() => parseCollectorHtml(manateeBill().replace(/COMBINED TAXES AND ASSESSMENTS:[^<]*/, ""), 2026), /gross totals missing/);
  assert.throws(() => parseCollectorHtml(manateeBill().replace("$1,743.56", "$1,743.57").replace("$4,480.54", "$4,480.55"), 2026), /do not reconcile/);
  assert.throws(() => parseCollectorHtml(manateeWithoutAssessments().replace(/2026/g, "2025"), 2026), /2026 bill not found/);
});
