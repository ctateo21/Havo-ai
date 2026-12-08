# County tax live contract checks

The county integrations have an opt-in smoke command for live parcel and bill
providers:

```sh
npm run test:live:county-tax
```

This command is intentionally separate from `npm test`, so normal local and CI
runs remain deterministic. It needs outbound network access. The TaxSys
(county-taxes.net) checks also need `FIRECRAWL_API_KEY`; without it they are
skipped with a clear message, and the direct-HTTP and ArcGIS checks still run.

## Production bill path

Current-owner bills (`resolveCurrentTaxBill`) and purchase estimates both go
through `officialParcelTax` → `fetchOfficialBill`
(`server/integrations/official-county-bills.ts`):

- **Pinellas, Polk, Manatee:** direct HTTP to the county collector sites
  (`pinellas.floridatax.us`, `polk.floridatax.us`,
  `secure.taxcollector.com`). Pinellas additionally requires the bill's
  physical address to match the requested street.
- **Hillsborough, Pasco, Hernando, Sarasota, Lee, Collier:** the TaxSys
  `county-taxes.net` account and annual bill pages, read through Firecrawl
  (`server/integrations/firecrawl-tax.ts`). A browser session is used only when
  the search page does not redirect straight to the account. When the search
  also lists tangible or business-tax accounts that mention the parcel, the
  result whose own account number is the parcel is chosen; it fails unless
  exactly one such real-estate result exists. The opened account must decode
  to the county's `real_estate` account, and the bill must contain the
  requested parcel.
- **Manatee** bills omit the assessments table when a parcel has no non-ad
  valorem assessments; those bills read as $0 assessments.

Every bill must reconcile: ad valorem + non-ad valorem = combined, and the
assessment lines must add up to the non-ad valorem total, all in integer cents.
The live check additionally requires ad valorem and combined totals above $0
(`server/integrations/official-bill-contract.ts`).

The legacy Apify Website Content Crawler path for TaxSys was retired. Apify is
still used for Zillow (`server/integrations/apify-zillow.ts`) and Realtor
(`server/integrations/realtor-apify.ts`) through `APIFY_TOKEN`.

## What a successful run checks

- Pinellas and Manatee ArcGIS resolve their fixtures to the exact expected
  street and city and preserve the lookup response shape.
- For Pinellas, Polk and Manatee (direct HTTP) and Hillsborough and Lee
  (Firecrawl TaxSys): the parcel resolver finds the fixture's exact street and
  city; the production collector identifier (folio for Hillsborough/Hernando,
  parcel ID otherwise) is passed to `fetchOfficialBill` for the current bill
  year; and the returned bill has the production shape, the current tax year,
  reconciled cents, ad valorem and combined totals above $0, the expected collector host, and (TaxSys) a real-estate
  account and annual bill URL. The Pinellas bill situs must equal the fixture.

No tax dollar amount is pinned; amounts change every year.

Approximate Firecrawl usage per run: 2 scrapes per TaxSys county when the
search redirects to the account (4 total), plus one browser session (about one
minute) per county when it does not.

## Scheduled monitoring

The repository includes an isolated GitHub Actions workflow at
`.github/workflows/county-tax-live-contract.yml`. It runs every Monday at
14:17 UTC and can also be started manually from the Actions tab. It is not
part of normal pull-request checks, because it calls live county providers.

The workflow reads `FIRECRAWL_API_KEY` from the repository Actions secrets
(**Settings → Secrets and variables → Actions**). It passes the value only to
the live test process and never prints it. When the check fails, it retains
`county-tax-live-contract.log` as a downloadable Actions artifact for 90 days
and opens (or comments on) the tracked
`[Automated] County tax live contract check is failing` issue. Close that issue
after a successful diagnosis or recovery; a later failure will create a new
alert.

## Public fixtures

Bill fixtures must be ordinary **taxable** parcels. Government-owned and other
exempt parcels bill $0 ad valorem, which hides reader failures, so the check
fails whenever a bill's ad valorem tax or combined total is $0 or missing.
Non-ad valorem assessments may be $0 (many homes have none).

Bill fixtures:

- Pinellas: `501 5th Ave NE, St Petersburg, FL 33701` (commercial)
- Polk: `45098 Hwy 54, Lakeland, FL 33809` (commercial utility parcel)
- Manatee: `1318 67th St W, Bradenton, FL 34209` (single-family home with no
  assessments, so the collector omits the assessments table)
- Hillsborough: `19859 Angel Ln, Odessa, FL 33556` (single-family home)
- Lee: `18226 Maple Rd, Fort Myers, FL 33967` (single-family home; the
  search also lists business-tax accounts for the same parcel)

The Pinellas and Manatee parcel-lookup shape checks use
`501 5th Ave NE, St Petersburg` and `1305 17th St W, Palmetto` (county-owned
fairgrounds); they do not check bill amounts.

## Rotating a fixture

Rotate a fixture only when the county record itself has legitimately changed,
not merely because the provider is temporarily unavailable.

1. Choose a taxable parcel from public county records (not government-owned
   or otherwise exempt). Never use a customer address, and do not put owner
   names in code, fixtures or PR text.
2. Confirm the exact canonical situs street and city from the parcel resolver.
3. Confirm the collector shows exactly one real-estate account and a current
   annual bill with ad valorem tax above $0.
4. Update the fixture in `scripts/county-tax-live-contract.test.ts`. Do not pin
   its parcel ID or any tax dollar amount.
5. Run `npm run test:live:county-tax` twice.
