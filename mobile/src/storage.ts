import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const GUEST_KEY = "havo_guest_quote";
const HOMES_KEY = "havo_saved_homes_v1";
const PUSH_KEY = "havo_push_token";

async function setSecure(key: string, value: string) {
  if (Platform.OS === "web") {
    await AsyncStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function getSecure(key: string) {
  if (Platform.OS === "web") return AsyncStorage.getItem(key);
  return SecureStore.getItemAsync(key);
}

export async function saveGuestToken(token: string) {
  await setSecure(GUEST_KEY, token);
}

export async function loadGuestToken() {
  return getSecure(GUEST_KEY);
}

export async function savePushToken(token: string) {
  await AsyncStorage.setItem(PUSH_KEY, token);
}

export async function loadPushToken() {
  return AsyncStorage.getItem(PUSH_KEY);
}

export interface SavedHome {
  id: string;
  address: string;
  savedAt: string;
  price: number;
  monthlyPayment: number;
  downPaymentPct: number;
  interestRate: number;
  loanType: string;
  annualTaxes: number;
  annualHOIns: number;
  annualFloodIns: number;
  hoaMonthly: number;
  propertyType?: string;
  occupancyType: "primary" | "secondary" | "investment";
  breakdown: {
    principalAndInterest: number;
    monthlyTax: number;
    monthlyInsurance: number;
    monthlyFlood: number;
    mortgageInsurance: number;
    hoaMonthly: number;
  };
  insuranceFromCarrier?: boolean;
  photoUrl?: string;
}

export async function loadLocalHomes(): Promise<SavedHome[]> {
  const raw = await AsyncStorage.getItem(HOMES_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveLocalHomes(homes: SavedHome[]) {
  await AsyncStorage.setItem(HOMES_KEY, JSON.stringify(homes));
}
