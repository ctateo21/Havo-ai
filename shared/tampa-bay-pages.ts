/** Indexable Tampa Bay cost pages. Kept in shared so the server allow-list,
 * sitemap, and the React routes cannot drift apart. */
export const TAMPA_BAY_HUB_PATH = "/tampa-bay-home-costs";

export const TAMPA_BAY_COUNTY_SLUGS = [
  "hillsborough",
  "pinellas",
  "pasco",
  "polk",
  "sarasota",
] as const;

export type TampaBayCountySlug = (typeof TAMPA_BAY_COUNTY_SLUGS)[number];

export const TAMPA_BAY_PATHS: string[] = [
  TAMPA_BAY_HUB_PATH,
  ...TAMPA_BAY_COUNTY_SLUGS.map(slug => `${TAMPA_BAY_HUB_PATH}/${slug}`),
];

export function isTampaBayCountySlug(value: string | undefined | null): value is TampaBayCountySlug {
  return TAMPA_BAY_COUNTY_SLUGS.includes(value as TampaBayCountySlug);
}
