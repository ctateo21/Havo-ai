/**
 * First-touch sign-up attribution.
 *
 * The browser records where a visitor first came from (UTM parameters and the
 * referring site) once, keeps it in localStorage, and attaches it to a new
 * account. The server re-sanitizes it before it reaches the CRM, because the
 * values arrive from the browser and must be treated as untrusted text.
 *
 * Only the referring origin and path are kept, never a query string, and only
 * the landing path is kept, never its query (which can hold an address).
 */

export const SIGNUP_ATTRIBUTION_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "referring_domain",
  "referrer",
  "landing_path",
  "first_seen_at",
] as const;

export type SignupAttributionKey = typeof SIGNUP_ATTRIBUTION_KEYS[number];
export type SignupAttribution = Partial<Record<SignupAttributionKey, string>>;

const MAX_LENGTH: Record<SignupAttributionKey, number> = {
  utm_source: 80,
  utm_medium: 80,
  utm_campaign: 120,
  utm_term: 120,
  utm_content: 120,
  referring_domain: 120,
  referrer: 300,
  landing_path: 200,
  first_seen_at: 40,
};

function cleanText(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  // Drop control characters and collapse whitespace; CRM notes are plain text.
  const text = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return text ? text.slice(0, max) : undefined;
}

/** Keep only known keys, as short plain strings. Anything else is dropped. */
export function sanitizeSignupAttribution(input: unknown): SignupAttribution | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const source = input as Record<string, unknown>;
  const out: SignupAttribution = {};
  for (const key of SIGNUP_ATTRIBUTION_KEYS) {
    const value = cleanText(source[key], MAX_LENGTH[key]);
    if (value) out[key] = value;
  }
  if (out.referrer && !/^https?:\/\//i.test(out.referrer)) delete out.referrer;
  if (out.landing_path && !out.landing_path.startsWith("/")) delete out.landing_path;
  if (out.first_seen_at && !Number.isFinite(Date.parse(out.first_seen_at))) delete out.first_seen_at;
  return Object.keys(out).length ? out : null;
}

/** One short label for where a sign-up came from: UTM source, else referring site, else direct. */
export function signupSourceLabel(attribution: SignupAttribution | null | undefined): string {
  const label = attribution?.utm_source || attribution?.referring_domain || "direct";
  return label.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "direct";
}

/** CRM tags for a new account. Short, lowercase, and free of user-entered free text beyond UTM values. */
export function signupAttributionTags(attribution: SignupAttribution | null | undefined): string[] {
  const tags = ["Havo Signup", "Havo source: " + signupSourceLabel(attribution)];
  if (attribution?.utm_campaign) tags.push("Havo campaign: " + attribution.utm_campaign.slice(0, 60));
  return tags;
}

/** One plain-text line for a CRM note. */
export function signupAttributionNote(attribution: SignupAttribution | null | undefined): string {
  if (!attribution) return "Sign-up source: direct (no campaign or referrer recorded)";
  const parts = [
    "source " + signupSourceLabel(attribution),
    attribution.utm_medium && "medium " + attribution.utm_medium,
    attribution.utm_campaign && "campaign " + attribution.utm_campaign,
    attribution.utm_content && "content " + attribution.utm_content,
    attribution.referring_domain && "referrer " + attribution.referring_domain,
    attribution.landing_path && "landing " + attribution.landing_path,
  ].filter(Boolean);
  return "Sign-up source: " + parts.join(", ");
}
