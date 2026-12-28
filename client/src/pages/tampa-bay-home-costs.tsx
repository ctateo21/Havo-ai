import { useState, type FormEvent } from "react";
import { Helmet } from "react-helmet";
import { Link, useLocation, useRoute } from "wouter";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MortgageCompliance } from "@/components/mortgage-compliance";
import { useGooglePlaces } from "@/hooks/use-google-places";
import { breakdownPath } from "@/lib/share-link";
import {
  TAMPA_BAY_HUB_PATH,
  isTampaBayCountySlug,
  type TampaBayCountySlug,
} from "@shared/tampa-bay-pages";

const PAGE_ORIGIN = "https://havofl.com";

type CountyCopy = {
  slug: TampaBayCountySlug;
  name: string;
  places: string;
  title: string;
  description: string;
  lede: string;
  local: string;
};

const COUNTIES: Record<TampaBayCountySlug, CountyCopy> = {
  hillsborough: {
    slug: "hillsborough",
    name: "Hillsborough County",
    places: "Tampa, Brandon, Riverview, and Plant City",
    title: "Hillsborough County Home Costs | Real Monthly Payment | Havo",
    description: "See why a Hillsborough County listing payment misses Florida's post-sale property tax reset, wind insurance, and FEMA flood zone. Run any Tampa address on Havo.",
    lede: "Hillsborough County includes Tampa, Brandon, Riverview, and Plant City. A listing payment for a house here usually leaves out the tax bill a buyer actually inherits after the sale, plus wind and flood.",
    local: "Homes near Tampa Bay, the Hillsborough River, and low-lying neighborhoods are more likely to sit in a higher-risk FEMA flood zone than inland Plant City. That changes whether a loan requires a separate flood policy. It does not change the statewide rule that a sale can reset the seller's capped property-tax assessment.",
  },
  pinellas: {
    slug: "pinellas",
    name: "Pinellas County",
    places: "St. Petersburg, Clearwater, Largo, and the Gulf beaches",
    title: "Pinellas County Home Costs | Real Monthly Payment | Havo",
    description: "Pinellas County monthly cost includes the post-sale Florida property tax reset, Gulf wind insurance, and flood zones in St. Petersburg, Clearwater, and the beaches.",
    lede: "Pinellas County is a peninsula. St. Petersburg, Clearwater, Largo, and the Gulf beaches often carry more wind and flood exposure than a house a few miles inland.",
    local: "Barrier-island and bayfront homes are the ones most likely to land in a FEMA Special Flood Hazard Area. A homeowners policy still prices hurricane wind separately from flood. The seller's current tax bill is also a poor guide: Florida's Save Our Homes cap does not transfer to the buyer at the old assessment.",
  },
  pasco: {
    slug: "pasco",
    name: "Pasco County",
    places: "Wesley Chapel, Land O' Lakes, New Port Richey, and Zephyrhills",
    title: "Pasco County Home Costs | Real Monthly Payment | Havo",
    description: "What a Pasco County home costs per month after Florida's property tax reset, homeowners and wind insurance, and flood zone. Check any address free on Havo.",
    lede: "Pasco County mixes inland new construction in Wesley Chapel and Land O' Lakes with Gulf communities such as New Port Richey and Hudson.",
    local: "Two Pasco houses at the same list price can have very different insurance and flood bills depending on how close they are to the Gulf and how new the roof and construction are. Both still face a property-tax reset at sale. A listing that shows only principal and interest, or the seller's current tax bill, is not the buyer's monthly cost.",
  },
  polk: {
    slug: "polk",
    name: "Polk County",
    places: "Lakeland, Winter Haven, and Bartow",
    title: "Polk County Home Costs | Real Monthly Payment | Havo",
    description: "Polk County buyers still face Florida's post-sale property tax reset and homeowners insurance, even inland of Tampa Bay. Run the address on Havo for the full monthly cost.",
    lede: "Polk County — Lakeland, Winter Haven, and Bartow — sits inland of Tampa Bay. Wind and flood exposure is often lower than on the Gulf, and the monthly cost is still not the listing-app payment.",
    local: "Inland does not mean the seller's tax bill carries over. A homestead that has been capped for years can show a tax number far below what a buyer pays after the assessment moves toward current value. Florida homeowners insurance still prices hurricane wind. Flood insurance depends on the FEMA zone for that lot, not on the county's reputation.",
  },
  sarasota: {
    slug: "sarasota",
    name: "Sarasota County",
    places: "Sarasota, Venice, North Port, and Siesta and Lido Keys",
    title: "Sarasota County Home Costs | Real Monthly Payment | Havo",
    description: "Sarasota County monthly cost: post-sale property tax reset, southwest Florida wind insurance, and flood zones on the keys and the mainland. Check an address on Havo.",
    lede: "Sarasota County runs from North Port and Venice to the city of Sarasota and the barrier keys. Coastal wind and flood are a larger share of the monthly bill here than in inland Polk.",
    local: "Havo's Florida education guide groups Sarasota with the southwest coastal insurance band, about 1.34% to 2.07% of rebuild cost per year, versus about 1.10% to 1.70% for Hillsborough, Pinellas, and Pasco. Those are regional planning ranges, not a quote. Rebuild cost is not the sale price. Live carrier quotes inside a Havo insurance estimate are real-time carrier rates via Tateo & Co.",
  },
};

const ILLUSTRATION = {
  salePrice: "$450,000",
  sellerTax: "$2,400 a year",
  buyerTax: "$6,000 a year",
  note: "Illustration only, not a tax bill or a quote. A long-time Florida homestead can show a low tax bill because the Save Our Homes cap limited how fast the assessment rose. A buyer of that same house starts closer to current value, then applies their own exemptions if they qualify. A $450,000 sale does not transfer the seller's $2,400 bill. The buyer's bill in this illustration is about $6,000 before their own exemptions. Your address will not match these dollars.",
};

function FaqJson({ entries }: { entries: { q: string; a: string }[] }) {
  const data = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: entries.map(entry => ({
      "@type": "Question",
      name: entry.q,
      acceptedAnswer: { "@type": "Answer", text: entry.a },
    })),
  };
  return <script type="application/ld+json">{JSON.stringify(data)}</script>;
}

function AddressLaunch({ countyLabel, inputId }: { countyLabel: string; inputId: string }) {
  const [, setLocation] = useLocation();
  const [address, setAddress] = useState("");
  const { bindInputRef } = useGooglePlaces({
    onPlaceSelected: place => {
      const next = place.formatted_address?.trim();
      if (!next) return;
      setAddress(next);
      setLocation(breakdownPath(next, window.location.search));
    },
  });

  function launch(event: FormEvent) {
    event.preventDefault();
    const next = address.trim();
    if (next.length < 5) return;
    setLocation(breakdownPath(next, window.location.search));
  }

  return (
    <form onSubmit={launch} className="rounded-2xl border border-border bg-white p-4 shadow-sm sm:p-5">
      <label htmlFor={inputId} className="font-display text-lg font-bold text-foreground">
        See the full monthly cost
      </label>
      <p className="mt-1 text-sm text-muted-foreground">
        Enter a {countyLabel} address. Havo opens the mortgage, post-sale property tax, homeowners insurance, and flood breakdown. Your first one is free.
      </p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
          <input
            id={inputId}
            ref={bindInputRef}
            value={address}
            onChange={event => setAddress(event.target.value)}
            aria-label={`${countyLabel} property address`}
            placeholder="Street, city, FL"
            autoComplete="off"
            className="h-12 w-full rounded-xl border border-input bg-background pl-10 pr-3 text-base outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <Button type="submit" className="h-12 rounded-xl bg-secondary px-5 text-base font-semibold text-white hover:bg-secondary/90">
          Run this address
        </Button>
      </div>
    </form>
  );
}

function CountyNav({ current }: { current: TampaBayCountySlug | null }) {
  return (
    <nav aria-label="Tampa Bay counties" className="flex flex-wrap gap-2">
      <Link
        href={TAMPA_BAY_HUB_PATH}
        className={`rounded-full px-3 py-1.5 text-sm font-semibold ${current === null ? "bg-primary text-white" : "bg-white text-foreground ring-1 ring-border hover:text-primary"}`}
      >
        Tampa Bay
      </Link>
      {Object.values(COUNTIES).map(county => (
        <Link
          key={county.slug}
          href={`${TAMPA_BAY_HUB_PATH}/${county.slug}`}
          className={`rounded-full px-3 py-1.5 text-sm font-semibold ${current === county.slug ? "bg-primary text-white" : "bg-white text-foreground ring-1 ring-border hover:text-primary"}`}
        >
          {county.name.replace(" County", "")}
        </Link>
      ))}
    </nav>
  );
}

export default function TampaBayHomeCosts() {
  const [, countyParams] = useRoute<{ county: string }>(`${TAMPA_BAY_HUB_PATH}/:county`);
  const slug = countyParams?.county;
  if (slug && !isTampaBayCountySlug(slug)) {
    return (
      <section className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="font-display text-3xl font-bold">That county page is not on Havo</h1>
        <p className="mt-3 text-muted-foreground">The Tampa Bay cost guides cover Hillsborough, Pinellas, Pasco, Polk, and Sarasota.</p>
        <Link href={TAMPA_BAY_HUB_PATH} className="mt-6 inline-block font-semibold text-primary">Back to Tampa Bay home costs</Link>
      </section>
    );
  }
  const county = slug && isTampaBayCountySlug(slug) ? COUNTIES[slug] : null;
  const path = county ? `${TAMPA_BAY_HUB_PATH}/${county.slug}` : TAMPA_BAY_HUB_PATH;
  const title = county ? county.title : "Tampa Bay Home Costs | The Monthly Payment Listing Sites Miss | Havo";
  const description = county
    ? county.description
    : "What a Tampa Bay home really costs each month: mortgage, Florida's post-sale property tax reset, wind and homeowners insurance, and FEMA flood zones. Run any address free on Havo.";
  const faqs = [
    {
      q: county
        ? `Why is the monthly cost of a ${county.name} home different from the listing?`
        : "Why is the monthly cost of a Tampa Bay home different from the listing?",
      a: "Listing apps often show principal and interest, and sometimes the seller's current property-tax bill. In Florida, a sale can reset the Save Our Homes assessment cap, so the buyer is taxed closer to current value. Homeowners insurance prices Florida wind risk, and a higher-risk FEMA flood zone usually adds a separate flood policy when there is a mortgage.",
    },
    {
      q: "Does the seller's Florida property tax bill transfer to the buyer?",
      a: "No. The Save Our Homes cap limits how fast a homestead assessment can rise for that owner, generally to the change in CPI or 3 percent, whichever is lower. At sale the cap resets. The buyer may claim their own homestead and other exemptions if they qualify, but they do not inherit the seller's capped taxable value.",
    },
    {
      q: "When does flood insurance show up in the monthly payment?",
      a: "FEMA zones beginning with A or V are Special Flood Hazard Areas. A mortgage on a home in one of those zones usually requires flood insurance, which is not included in a standard homeowners policy. Zone X is lower risk. The zone is specific to the structure and the lot, so the address has to be checked.",
    },
    {
      q: "Are the dollar figures on this page a quote?",
      a: "No. Every dollar comparison on this page is an illustration of how a listing payment and a buyer's payment can diverge. Havo's address breakdown is an estimate, not a loan offer, tax bill, or insurance binder.",
    },
  ];

  return (
    <article className="bg-background">
      <Helmet>
        <title>{title}</title>
        <meta name="description" content={description} />
        <link rel="canonical" href={`${PAGE_ORIGIN}${path}`} />
        <meta name="robots" content="index,follow" />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:type" content="website" />
        <meta property="og:url" content={`${PAGE_ORIGIN}${path}`} />
        <meta property="og:image" content="https://havofl.com/havo-og-v1.png" />
        <FaqJson entries={faqs} />
      </Helmet>

      <div className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
        <p className="text-sm font-semibold uppercase tracking-wide text-primary">Florida monthly cost</p>
        <h1 className="mt-2 font-display text-3xl font-extrabold leading-tight text-foreground sm:text-5xl">
          {county ? `${county.name} home costs` : "What a Tampa Bay home actually costs each month"}
        </h1>
        <p className="mt-4 text-base leading-relaxed text-foreground/80 sm:text-lg">
          {county
            ? county.lede
            : "Listing sites are built to sell the house. They are not built to show the payment a Tampa Bay buyer will make after Florida's property-tax reset, wind insurance, and flood zone. Havo is."}
        </p>
        <p className="mt-3 text-sm text-muted-foreground">
          {county ? county.places : "Hillsborough, Pinellas, Pasco, Polk, and Sarasota."} Free for your first address. No account required to see the breakdown.
        </p>

        <div className="mt-6">
          <CountyNav current={county?.slug ?? null} />
        </div>

        <div className="mt-8">
          <AddressLaunch countyLabel={county ? county.name : "Tampa Bay"} inputId="tampa-bay-address" />
        </div>

        <section className="mt-10 space-y-4 text-base leading-relaxed text-foreground/90">
          <h2 className="font-display text-2xl font-bold">The payment a listing leaves out</h2>
          <p>
            A mortgage calculator on a listing usually starts with price, down payment, and a sample rate. That is principal and interest. In the Tampa Bay area the rest of the monthly cost is often larger than buyers expect, and it is specific to the house.
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li><strong>Property tax resets at sale.</strong> Florida's Save Our Homes cap protects the current homestead owner, not the next one. The bill printed on a listing is often the seller's capped bill.</li>
            <li><strong>Homeowners insurance prices wind.</strong> A national average premium does not describe a Florida policy. Roof age, construction, and distance to the water move the number.</li>
            <li><strong>Flood is its own policy.</strong> FEMA maps, not the listing photo, decide whether a loan requires flood insurance.</li>
          </ul>
          {county && <p>{county.local}</p>}
        </section>

        <section className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-5" aria-label="Illustration, not a quote">
          <p className="text-xs font-bold uppercase tracking-wide text-amber-900">Example only, not a quote</p>
          <h2 className="mt-1 font-display text-xl font-bold text-foreground">How a {ILLUSTRATION.salePrice} sale can change the tax line</h2>
          <p className="mt-3 text-sm leading-relaxed text-foreground/90">{ILLUSTRATION.note}</p>
          <dl className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-white p-3">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">List price in this example</dt>
              <dd className="mt-1 font-display text-2xl font-bold">{ILLUSTRATION.salePrice}</dd>
            </div>
            <div className="rounded-xl bg-white p-3">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Seller's capped bill, illustrated</dt>
              <dd className="mt-1 font-display text-2xl font-bold">{ILLUSTRATION.sellerTax}</dd>
            </div>
            <div className="rounded-xl bg-white p-3">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">New buyer, illustrated</dt>
              <dd className="mt-1 font-display text-2xl font-bold">{ILLUSTRATION.buyerTax}</dd>
            </div>
          </dl>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">Questions buyers ask</h2>
          <div className="mt-4 divide-y divide-border rounded-2xl border border-border bg-white">
            {faqs.map(faq => (
              <details key={faq.q} className="group px-4 py-3">
                <summary className="cursor-pointer font-semibold text-foreground">{faq.q}</summary>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{faq.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">Run the address, not the example</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Havo estimates principal and interest, the post-sale property tax, homeowners insurance, and flood for the Florida address you enter. Create a free account if you want to save the home, compare another one, or turn on a rate alert. The first breakdown does not require an account.
          </p>
          <div className="mt-4">
            <AddressLaunch countyLabel={county ? county.name : "Tampa Bay"} inputId="tampa-bay-address-bottom" />
          </div>
        </section>

        <footer className="mt-10 space-y-3 border-t border-border pt-6 text-sm text-muted-foreground">
          <p>Equal Housing Lender. Estimates are not a loan offer, a property-tax bill, or an insurance binder.</p>
          <MortgageCompliance />
          <p>
            <Link href="/education" className="font-semibold text-primary">More Florida guides</Link>
          </p>
        </footer>
      </div>
    </article>
  );
}
