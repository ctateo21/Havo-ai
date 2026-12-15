import {
  sanitizeSignupAttribution,
  signupSourceLabel,
  type SignupAttribution,
} from "@shared/signup-attribution";

/** localStorage key for the visitor's first-touch source. Never overwritten once set. */
export const FIRST_TOUCH_STORAGE_KEY = "havo_first_touch_v1";

const UTM_PARAMS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;

type StorageLike = Pick<Storage, "getItem" | "setItem">;
type LocationLike = Pick<Location, "search" | "pathname" | "hostname">;

function defaultStorage(): StorageLike | null {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
}

export function readFirstTouch(storage: StorageLike | null = defaultStorage()): SignupAttribution | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(FIRST_TOUCH_STORAGE_KEY);
    return raw ? sanitizeSignupAttribution(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function bareHost(host: string): string {
  return host.toLowerCase().replace(/^www\./, "");
}

/** Build the attribution for this visit from the URL and referrer, without storing it. */
export function attributionFromVisit(
  location: LocationLike,
  referrer: string,
  now: Date = new Date(),
): SignupAttribution {
  const params = new URLSearchParams(location.search);
  const raw: Record<string, string> = {};
  for (const key of UTM_PARAMS) {
    const value = params.get(key);
    if (value) raw[key] = value;
  }
  if (referrer) {
    try {
      const url = new URL(referrer);
      if ((url.protocol === "https:" || url.protocol === "http:") && bareHost(url.hostname) !== bareHost(location.hostname)) {
        raw.referring_domain = bareHost(url.hostname);
        // Origin and path only: a referrer's query string can carry personal data.
        raw.referrer = url.origin + url.pathname;
      }
    } catch {
      // Ignore an unparsable referrer.
    }
  }
  raw.landing_path = location.pathname || "/";
  raw.first_seen_at = now.toISOString();
  return sanitizeSignupAttribution(raw) ?? { landing_path: "/", first_seen_at: now.toISOString() };
}

/**
 * Record the first touch once. Later visits never overwrite it, so the
 * account keeps the source that first brought the person to Havo.
 */
export function captureFirstTouch(
  location: LocationLike | null = typeof window === "undefined" ? null : window.location,
  referrer: string = typeof document === "undefined" ? "" : document.referrer,
  storage: StorageLike | null = defaultStorage(),
  now: Date = new Date(),
): SignupAttribution | null {
  if (!location) return null;
  const existing = readFirstTouch(storage);
  if (existing) return existing;
  const visit = attributionFromVisit(location, referrer, now);
  try {
    storage?.setItem(FIRST_TOUCH_STORAGE_KEY, JSON.stringify(visit));
  } catch {
    // Private browsing or a full quota: attribution is best-effort only.
  }
  return visit;
}

/** Flat event properties for analytics (PostHog), prefixed so they never collide with built-ins. */
export function firstTouchAnalyticsProps(attribution: SignupAttribution | null): Record<string, string> {
  const props: Record<string, string> = { signup_source: signupSourceLabel(attribution) };
  if (!attribution) return props;
  for (const [key, value] of Object.entries(attribution)) {
    if (value) props["first_touch_" + key] = value;
  }
  return props;
}
