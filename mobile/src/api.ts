import { Platform } from "react-native";
import { API_URL } from "./config";
import { loadGuestToken, saveGuestToken } from "./storage";

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let accessToken: string | null = null;
let guestCookie: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

function cookieFromSetCookie(header: string | null): string | null {
  if (!header) return null;
  const match = /(?:^|,)\s*(havo_first_quote=[^;]+)/i.exec(header);
  return match ? match[1] : null;
}

async function headers(extra?: Record<string, string>): Promise<Record<string, string>> {
  const next: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "HavoApp/0.1",
    ...extra,
  };
  if (accessToken) next.Authorization = `Bearer ${accessToken}`;
  const guest = await loadGuestToken();
  if (guest) next["X-Havo-Guest-Quote"] = guest;
  if (guestCookie) next.Cookie = guestCookie;
  return next;
}

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: Platform.OS === "web" && API_URL ? "omit" : "include",
    headers: {
      ...(await headers()),
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  const setCookie = cookieFromSetCookie(response.headers.get("set-cookie"));
  if (setCookie) guestCookie = setCookie;
  const exposed = response.headers.get("x-havo-guest-quote");
  if (exposed) await saveGuestToken(exposed);
  return response;
}

async function readJson(response: Response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { error: text || "Unexpected response" };
  }
}

export async function startAnonymousQuote(address: string, quoteType = "purchase") {
  const response = await apiFetch("/api/anonymous-quote/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ quoteType, address }),
  });
  const data = await readJson(response);
  if (!response.ok) {
    throw new ApiError(data.error || "Could not start this quote.", response.status, data.code);
  }
  if (typeof data.guestToken === "string" && data.guestToken) {
    await saveGuestToken(data.guestToken);
  }
  return data;
}

export async function getMortgageRates(): Promise<{ conventional: number; fha: number; va: number }> {
  const response = await apiFetch("/api/mortgage-rates");
  const data = await readJson(response);
  if (!response.ok) throw new ApiError("Could not load mortgage rates.", response.status);
  return data;
}

export async function getRefiRates(): Promise<{ rates: Array<{ name: string; rate: number; type: string }>; disclaimer?: string }> {
  const response = await apiFetch("/api/rates");
  const data = await readJson(response);
  if (!response.ok) throw new ApiError("Could not load refinance rates.", response.status);
  return data;
}

export async function lookupProperty(address: string) {
  const response = await apiFetch("/api/zillow-property-lookup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ addressOrUrl: address }),
  });
  const data = await readJson(response);
  if (!response.ok) throw new ApiError(data.error || "Property lookup failed.", response.status, data.code);
  return data.property ?? data;
}

export async function getFloodZone(address: string) {
  for (let i = 0; i < 8; i++) {
    const response = await apiFetch(`/api/flood-zone?address=${encodeURIComponent(address)}`);
    const data = await readJson(response);
    if (!response.ok) throw new ApiError(data.error || "Flood lookup failed.", response.status, data.code);
    if (data.status !== "checking") return data;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return { zone: null, requiresFloodInsurance: false, status: "checking" };
}

export async function getAmi(address: string) {
  const response = await apiFetch(`/api/ami?address=${encodeURIComponent(address)}`);
  const data = await readJson(response);
  if (!response.ok) return null;
  return data as { annualAMI?: number; monthlyAMI?: number };
}

export async function getQuickTax(address: string, purchasePrice: number, isPrimaryResidence: boolean) {
  const response = await apiFetch("/api/property-tax/quick", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address, purchasePrice, isPrimaryResidence }),
  });
  const data = await readJson(response);
  if (!response.ok) throw new ApiError(data.error || "Property tax lookup failed.", response.status, data.code);
  if (data.officialState === "pending" && data.key) {
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      const poll = await apiFetch(`/api/property-tax/official-status?key=${encodeURIComponent(data.key)}`);
      if (poll.status === 404) break;
      const next = await readJson(poll);
      if (next.annualTax != null) Object.assign(data, next);
      if (next.officialState && next.officialState !== "pending") break;
    }
  }
  return data as {
    annualTax: number | null;
    monthlyTax: number | null;
    status: string;
    officialState: string;
    label?: string;
    reason?: string;
  };
}

export async function getSharedInsurance(address: string, occupancy: string) {
  const params = new URLSearchParams({ address, policyType: "HO3", occupancy });
  const response = await apiFetch(`/api/insurance/shared-estimate?${params.toString()}`);
  if (!response.ok) return null;
  const data = await readJson(response);
  if (typeof data?.annual === "number" && data.annual > 0) return data as { annual: number; monthly: number };
  return null;
}

export async function getGoogleMapsKey(): Promise<string> {
  const response = await apiFetch("/api/config/google-maps-api-key");
  const data = await readJson(response);
  return typeof data.apiKey === "string" ? data.apiKey : "";
}

export async function searchFloridaAddresses(query: string): Promise<string[]> {
  const key = await getGoogleMapsKey();
  if (!key || query.trim().length < 3) return [];
  const url =
    "https://maps.googleapis.com/maps/api/place/autocomplete/json?" +
    new URLSearchParams({
      input: query,
      key,
      components: "country:us",
      types: "address",
    }).toString();
  const response = await fetch(url);
  const data = await response.json();
  const predictions = Array.isArray(data.predictions) ? data.predictions : [];
  return predictions
    .map((p: { description?: string }) => p.description || "")
    .filter((d: string) => /\b(FL|Florida)\b/i.test(d));
}

export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  const key = await getGoogleMapsKey();
  if (key) {
    const url =
      "https://maps.googleapis.com/maps/api/geocode/json?" +
      new URLSearchParams({ latlng: `${lat},${lng}`, key }).toString();
    const response = await fetch(url);
    const data = await response.json();
    const result = data.results?.[0];
    if (result?.formatted_address) return result.formatted_address as string;
  }
  return null;
}
