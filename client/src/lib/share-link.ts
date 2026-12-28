/** Query keys PostHog and first-touch attribution already understand.
 * Address and price are product params and are copied separately. */
export const TRACKING_QUERY_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
] as const;

const MIN_SHARE_PRICE = 10_000;
const MAX_SHARE_PRICE = 50_000_000;

export function parseSharePrice(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < MIN_SHARE_PRICE || value > MAX_SHARE_PRICE) return null;
  return Math.round(value);
}

function readSearch(search: string): URLSearchParams {
  const trimmed = search.startsWith("?") ? search.slice(1) : search;
  return new URLSearchParams(trimmed);
}

/** Copy campaign params onto another URL so a later pageview still has them. */
export function withTracking(pathAndQuery: string, sourceSearch: string): string {
  const [path, query = ""] = pathAndQuery.split("?");
  const params = new URLSearchParams(query);
  const source = readSearch(sourceSearch);
  for (const key of TRACKING_QUERY_KEYS) {
    const value = source.get(key)?.trim();
    if (value && !params.has(key)) params.set(key, value.slice(0, 200));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

/**
 * Full monthly-cost breakdown for a shared home.
 * `share=1` asks the estimate flow to open the results, not a blank form.
 * `services=all` is the existing "complete picture" purchase route.
 */
export function breakdownPath(address: string, sourceSearch = ""): string {
  const trimmed = address.trim();
  if (!trimmed) return withTracking("/", sourceSearch);
  const params = new URLSearchParams();
  params.set("address", trimmed);
  params.set("services", "all");
  params.set("share", "1");
  const price = parseSharePrice(readSearch(sourceSearch).get("price"));
  if (price != null) params.set("price", String(price));
  return withTracking(`/estimate?${params.toString()}`, sourceSearch);
}

export function readSharedAddress(search: string): string {
  return readSearch(search).get("address")?.trim() ?? "";
}
