import Constants from "expo-constants";

const extra = (Constants.expoConfig?.extra ?? {}) as {
  apiUrl?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
};

const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL;
// Empty string means same-origin, used by the hosted web preview and its /api proxy.
export const API_URL = (
  configuredApiUrl !== undefined
    ? configuredApiUrl
    : extra.apiUrl || "https://havofl.com"
).replace(/\/$/, "");
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || extra.supabaseUrl || "";
export const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || extra.supabaseAnonKey || "";
