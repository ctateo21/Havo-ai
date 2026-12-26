import React, { useEffect, useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import {
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_700Bold,
} from "@expo-google-fonts/dm-sans";
import {
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from "@expo-google-fonts/plus-jakarta-sans";
import { useFonts } from "expo-font";
import { ApiError, getRefiRates, reverseGeocode, searchFloridaAddresses, setAccessToken } from "./src/api";
import { calculateRefinance, formatMoney, isFloridaAddress } from "./src/calc";
import { runHomeEstimate, type HomeEstimate } from "./src/estimate";
import { loadHomes, persistHome, removeHome } from "./src/homes";
import { registerForPushNotifications, sendTestRateDropNotification } from "./src/notifications";
import { supabase, supabaseReady } from "./src/supabase";
import type { SavedHome } from "./src/storage";
import { colors, fonts, spacing } from "./src/theme";
import {
  Body,
  Card,
  Compliance,
  Field,
  Loading,
  MoneyRow,
  PrimaryButton,
  Screen,
  Title,
  Wordmark,
} from "./src/ui";

type Tab = "home" | "saved" | "refi" | "account";

export default function App() {
  const [fontsLoaded] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_700Bold,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });
  const [tab, setTab] = useState<Tab>("home");
  const [userId, setUserId] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [homes, setHomes] = useState<SavedHome[]>([]);
  const [estimate, setEstimate] = useState<HomeEstimate | null>(null);

  useEffect(() => {
    if (!supabaseReady) return;
    supabase.auth.getSession().then(({ data }) => {
      const session = data.session;
      setAccessToken(session?.access_token ?? null);
      setUserId(session?.user.id ?? null);
      setEmail(session?.user.email ?? null);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setAccessToken(session?.access_token ?? null);
      setUserId(session?.user.id ?? null);
      setEmail(session?.user.email ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    loadHomes(userId).then(setHomes).catch(() => undefined);
  }, [userId]);

  if (!fontsLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.cream, justifyContent: "center" }}>
        <Loading label="Loading Havo" />
      </View>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.cream }}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <Wordmark />
        <Text style={styles.headerSub}>Florida home costs · havofl.com</Text>
      </View>
      <View style={{ flex: 1 }}>
        {tab === "home" && (
          <HomeScreen
            estimate={estimate}
            setEstimate={setEstimate}
            onSave={async (item) => {
              const next = await persistHome(item, userId);
              setHomes(next);
              setTab("saved");
            }}
          />
        )}
        {tab === "saved" && (
          <SavedScreen
            homes={homes}
            onDelete={async (id) => setHomes(await removeHome(id, userId))}
          />
        )}
        {tab === "refi" && <RefiScreen />}
        {tab === "account" && (
          <AccountScreen email={email} userId={userId} savedAddress={homes[0]?.address} />
        )}
      </View>
      <View style={styles.tabs}>
        {(
          [
            ["home", "Estimate"],
            ["saved", "Saved"],
            ["refi", "Refinance"],
            ["account", "Account"],
          ] as const
        ).map(([id, label]) => (
          <Pressable key={id} onPress={() => setTab(id)} style={styles.tab}>
            <Text style={[styles.tabText, tab === id && styles.tabTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}

function HomeScreen({
  estimate,
  setEstimate,
  onSave,
}: {
  estimate: HomeEstimate | null;
  setEstimate: (value: HomeEstimate | null) => void;
  onSave: (home: SavedHome) => Promise<void>;
}) {
  const [query, setQuery] = useState("2910 W San Carlos St, Tampa, FL 33629");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nearNote, setNearNote] = useState<string | null>(null);

  useEffect(() => {
    const handle = setTimeout(() => {
      if (query.trim().length < 4) {
        setSuggestions([]);
        return;
      }
      searchFloridaAddresses(query).then(setSuggestions).catch(() => setSuggestions([]));
    }, 350);
    return () => clearTimeout(handle);
  }, [query]);

  async function run(address: string) {
    setBusy(true);
    setError(null);
    try {
      const result = await runHomeEstimate(address);
      setEstimate(result);
    } catch (err) {
      const message =
        err instanceof ApiError && err.code === "SIGN_UP_REQUIRED"
          ? "Your first home check is free. Sign in on the Account tab to estimate another address."
          : err instanceof Error
            ? err.message
            : "Could not estimate this home.";
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  async function nearMe() {
    setNearNote(null);
    setError(null);
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== "granted") {
      setError("Location permission is needed to suggest the home you are standing near.");
      return;
    }
    const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    let address = await reverseGeocode(position.coords.latitude, position.coords.longitude);
    if (!address) {
      const places = await Location.reverseGeocodeAsync({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      });
      const place = places[0];
      if (place) {
        address = [place.streetNumber, place.street, place.city, place.region, place.postalCode]
          .filter(Boolean)
          .join(" ");
        if (place.region) address = `${[place.streetNumber, place.street].filter(Boolean).join(" ")}, ${place.city}, ${place.region} ${place.postalCode ?? ""}`.trim();
      }
    }
    if (!address) {
      setError("Could not resolve a street address from your location.");
      return;
    }
    if (!isFloridaAddress(address) && !/\bFL\b/i.test(address)) {
      setError("Homes near me currently works for Florida locations.");
      return;
    }
    setQuery(address);
    setNearNote(`Using the address near you: ${address}`);
    await run(address);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <Screen>
          <Title>See the full monthly cost</Title>
          <Body muted>
            Mortgage, property tax, homeowners insurance, and flood for a Florida home. First check works without an account.
          </Body>
          <View style={{ height: spacing.md }} />
          <Field
            value={query}
            onChangeText={setQuery}
            placeholder="Florida street address"
            autoCorrect={false}
            autoCapitalize="words"
          />
          {suggestions.slice(0, 5).map((item) => (
            <Pressable
              key={item}
              onPress={() => {
                setQuery(item);
                setSuggestions([]);
              }}
              style={styles.suggestion}
            >
              <Text style={styles.suggestionText}>{item}</Text>
            </Pressable>
          ))}
          <PrimaryButton label={busy ? "Estimating…" : "Estimate this home"} onPress={() => run(query)} disabled={busy} coral />
          <PrimaryButton label="Homes near me" onPress={nearMe} disabled={busy} />
          {nearNote ? <Body muted>{nearNote}</Body> : null}
          {busy ? <Loading label="Pulling tax, flood, insurance, and rate data" /> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {estimate ? <EstimateCard estimate={estimate} onSave={onSave} /> : null}
          <Compliance carrier={estimate?.cost.insuranceFromCarrier} />
        </Screen>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function EstimateCard({
  estimate,
  onSave,
}: {
  estimate: HomeEstimate;
  onSave: (home: SavedHome) => Promise<void>;
}) {
  const c = estimate.cost;
  return (
    <Card>
      <Text style={styles.address}>{estimate.address}</Text>
      <Text style={styles.total}>{formatMoney(c.totalMonthly)}/mo</Text>
      <Body muted>
        {formatMoney(estimate.price)} · {estimate.propertyType}
        {estimate.yearBuilt ? ` · built ${estimate.yearBuilt}` : ""}
      </Body>
      <MoneyRow label="Principal & interest" value={formatMoney(c.principalAndInterest)} hint={`${c.interestRate.toFixed(3)}% · 5% down · 30-year conventional`} />
      <MoneyRow label="Property tax" value={formatMoney(c.monthlyTax)} hint={estimate.taxLabel || estimate.taxStatus} />
      <MoneyRow
        label="Homeowners insurance"
        value={formatMoney(c.monthlyInsurance)}
        hint={c.insuranceFromCarrier ? "Real-time carrier rates via Tateo & Co" : "Planning estimate"}
      />
      <MoneyRow
        label="Flood insurance"
        value={formatMoney(c.monthlyFlood)}
        hint={estimate.floodZone ? `FEMA zone ${estimate.floodZone}` : "Zone pending"}
      />
      {c.mortgageInsurance > 0 ? <MoneyRow label="Mortgage insurance" value={formatMoney(c.mortgageInsurance)} /> : null}
      {c.hoaMonthly > 0 ? <MoneyRow label="HOA" value={formatMoney(c.hoaMonthly)} /> : null}
      <PrimaryButton
        coral
        label="Save this home"
        onPress={() =>
          onSave({
            id: `${Date.now()}`,
            address: estimate.address,
            savedAt: new Date().toISOString(),
            price: estimate.price,
            monthlyPayment: c.totalMonthly,
            downPaymentPct: 5,
            interestRate: c.interestRate,
            loanType: "conventional",
            annualTaxes: estimate.annualTaxes,
            annualHOIns: estimate.annualHOIns,
            annualFloodIns: estimate.annualFloodIns,
            hoaMonthly: estimate.hoaMonthly,
            propertyType: estimate.propertyType,
            occupancyType: "primary",
            breakdown: {
              principalAndInterest: c.principalAndInterest,
              monthlyTax: c.monthlyTax,
              monthlyInsurance: c.monthlyInsurance,
              monthlyFlood: c.monthlyFlood,
              mortgageInsurance: c.mortgageInsurance,
              hoaMonthly: c.hoaMonthly,
            },
            insuranceFromCarrier: c.insuranceFromCarrier,
            photoUrl: estimate.photoUrl,
          })
        }
      />
    </Card>
  );
}

function SavedScreen({ homes, onDelete }: { homes: SavedHome[]; onDelete: (id: string) => Promise<void> }) {
  const [left, setLeft] = useState<string | null>(homes[0]?.id ?? null);
  const [right, setRight] = useState<string | null>(homes[1]?.id ?? null);
  const a = homes.find((h) => h.id === left) ?? homes[0];
  const b = homes.find((h) => h.id === right) ?? homes[1];

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
      <Screen>
        <Title>Saved homes</Title>
        <Body muted>Saved on this device, and synced to your Havo account when you are signed in.</Body>
        <View style={{ height: spacing.md }} />
        {homes.length === 0 ? <Body>No saved homes yet. Run an estimate and tap Save.</Body> : null}
        {homes.map((home) => (
          <Card key={home.id}>
            <Text style={styles.address}>{home.address}</Text>
            <Text style={styles.total}>{formatMoney(home.monthlyPayment)}/mo</Text>
            <Body muted>{formatMoney(home.price)}</Body>
            <View style={styles.comparePick}>
              <Pressable onPress={() => setLeft(home.id)}>
                <Text style={[styles.pick, left === home.id && styles.pickOn]}>Compare A</Text>
              </Pressable>
              <Pressable onPress={() => setRight(home.id)}>
                <Text style={[styles.pick, right === home.id && styles.pickOn]}>Compare B</Text>
              </Pressable>
              <Pressable onPress={() => onDelete(home.id)}>
                <Text style={styles.delete}>Remove</Text>
              </Pressable>
            </View>
          </Card>
        ))}
        {a && b && a.id !== b.id ? (
          <Card>
            <Text style={styles.address}>Side-by-side</Text>
            <View style={styles.compareHead}>
              <Text style={styles.compareCol}>{a.address.split(",")[0]}</Text>
              <Text style={styles.compareCol}>{b.address.split(",")[0]}</Text>
            </View>
            {[
              ["Monthly", formatMoney(a.monthlyPayment), formatMoney(b.monthlyPayment)],
              ["Price", formatMoney(a.price), formatMoney(b.price)],
              ["Tax / yr", formatMoney(a.annualTaxes), formatMoney(b.annualTaxes)],
              ["Insurance / yr", formatMoney(a.annualHOIns), formatMoney(b.annualHOIns)],
              ["Flood / yr", formatMoney(a.annualFloodIns), formatMoney(b.annualFloodIns)],
              ["Rate", `${a.interestRate.toFixed(3)}%`, `${b.interestRate.toFixed(3)}%`],
            ].map(([label, av, bv]) => (
              <View key={label} style={styles.compareRow}>
                <Text style={styles.compareLabel}>{label}</Text>
                <Text style={styles.compareCol}>{av}</Text>
                <Text style={styles.compareCol}>{bv}</Text>
              </View>
            ))}
          </Card>
        ) : homes.length === 1 ? (
          <Body muted>Save a second home to compare them side by side.</Body>
        ) : null}
        <Compliance carrier={homes.some((h) => h.insuranceFromCarrier)} />
      </Screen>
    </ScrollView>
  );
}

function RefiScreen() {
  const [value, setValue] = useState("488000");
  const [balance, setBalance] = useState("350000");
  const [currentRate, setCurrentRate] = useState("7.50");
  const [newRate, setNewRate] = useState("7.42");
  const [yearsLeft, setYearsLeft] = useState("27");
  const [term, setTerm] = useState("30");
  const [closingPct, setClosingPct] = useState("2");
  const [liveNote, setLiveNote] = useState("Loading live refinance rates…");

  useEffect(() => {
    getRefiRates()
      .then((data) => {
        const thirty = data.rates?.find((r) => r.name.includes("30 Yr. Fixed"));
        if (thirty?.rate) setNewRate(String(thirty.rate));
        setLiveNote(thirty ? `Live 30-year rate ${thirty.rate}% from Havo.` : "Using the latest Havo rate.");
      })
      .catch(() => setLiveNote("Could not load live rates. Enter a rate to compare."));
  }, []);

  const result = useMemo(
    () =>
      calculateRefinance({
        appraisedValue: Number(value) || 0,
        loanBalance: Number(balance) || 0,
        currentInterestRate: Number(currentRate) || 0,
        newInterestRate: Number(newRate) || 0,
        currentTermRemainingYears: Number(yearsLeft) || 0,
        newLoanTermYears: Number(term) || 30,
        closingCostsPercent: Number(closingPct) || 0,
        closingCostsFixed: 0,
      }),
    [value, balance, currentRate, newRate, yearsLeft, term, closingPct],
  );

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
      <Screen>
        <Title>Refinance calculator</Title>
        <Body muted>{liveNote}</Body>
        <View style={{ height: spacing.md }} />
        <Body muted>Home value</Body>
        <Field value={value} onChangeText={setValue} keyboardType="numeric" placeholder="Home value" />
        <View style={{ height: 8 }} />
        <Body muted>Loan balance</Body>
        <Field value={balance} onChangeText={setBalance} keyboardType="numeric" placeholder="Loan balance" />
        <View style={{ height: 8 }} />
        <Body muted>Current rate %</Body>
        <Field value={currentRate} onChangeText={setCurrentRate} keyboardType="decimal-pad" placeholder="Current rate %" />
        <View style={{ height: 8 }} />
        <Body muted>New rate %</Body>
        <Field value={newRate} onChangeText={setNewRate} keyboardType="decimal-pad" placeholder="New rate %" />
        <View style={{ height: 8 }} />
        <Body muted>Years remaining</Body>
        <Field value={yearsLeft} onChangeText={setYearsLeft} keyboardType="numeric" placeholder="Years remaining" />
        <View style={{ height: 8 }} />
        <Body muted>New term (years)</Body>
        <Field value={term} onChangeText={setTerm} keyboardType="numeric" placeholder="New term years" />
        <View style={{ height: 8 }} />
        <Body muted>Closing costs %</Body>
        <Field value={closingPct} onChangeText={setClosingPct} keyboardType="decimal-pad" placeholder="Closing costs %" />
        <Card>
          <MoneyRow label="Current payment" value={formatMoney(result.monthlyPaymentCurrent)} hint="Principal & interest" />
          <MoneyRow label="New payment" value={formatMoney(result.monthlyPaymentNew)} hint="Principal & interest" />
          <MoneyRow label="Monthly savings" value={formatMoney(result.monthlySavings)} />
          <MoneyRow label="Closing costs" value={formatMoney(result.totalClosingCosts)} />
          <MoneyRow label="Break-even" value={result.breakEvenMonths ? `${result.breakEvenMonths} months` : "—"} />
        </Card>
        <Compliance />
      </Screen>
    </ScrollView>
  );
}

function AccountScreen({
  email,
  userId,
  savedAddress,
}: {
  email: string | null;
  userId: string | null;
  savedAddress?: string;
}) {
  const [formEmail, setFormEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pushStatus, setPushStatus] = useState("Push registration has not run yet.");

  async function signIn() {
    setMessage(null);
    const { error } = await supabase.auth.signInWithPassword({ email: formEmail.trim(), password });
    setMessage(error ? error.message : "Signed in. Saved homes will sync with havofl.com.");
  }

  async function signUp() {
    setMessage(null);
    const { error } = await supabase.auth.signUp({ email: formEmail.trim(), password });
    setMessage(error ? error.message : "Check your email to confirm the new Havo account.");
  }

  async function signOut() {
    await supabase.auth.signOut();
    setMessage("Signed out. Local saved homes stay on this device.");
  }

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
      <Screen>
        <Title>Account</Title>
        <Body muted>
          Sign in with the same email and password as havofl.com. The first home check does not require an account.
        </Body>
        <View style={{ height: spacing.md }} />
        {userId ? (
          <Card>
            <Body>Signed in as {email}</Body>
            <PrimaryButton label="Sign out" onPress={signOut} />
          </Card>
        ) : (
          <Card>
            <Field value={formEmail} onChangeText={setFormEmail} placeholder="Email" autoCapitalize="none" keyboardType="email-address" />
            <View style={{ height: 8 }} />
            <Field value={password} onChangeText={setPassword} placeholder="Password" secureTextEntry />
            <PrimaryButton coral label="Sign in" onPress={signIn} />
            <PrimaryButton label="Create account" onPress={signUp} />
          </Card>
        )}
        {message ? <Body>{message}</Body> : null}
        <Card>
          <Text style={styles.address}>Rate-drop alerts</Text>
          <Body muted>
            Registers this device for future push alerts when rates drop on a saved home. A test notification is enough for now.
          </Body>
          <PrimaryButton
            label="Register for notifications"
            onPress={async () => {
              const result = await registerForPushNotifications();
              setPushStatus(result.token ? `${result.status} Token stored on device.` : result.status);
            }}
          />
          <PrimaryButton
            coral
            label="Send test notification"
            onPress={async () => {
              await sendTestRateDropNotification(savedAddress);
              setPushStatus("Test notification scheduled.");
            }}
          />
          <Body muted>{pushStatus}</Body>
        </Card>
        <Compliance />
      </Screen>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.sm },
  headerSub: { fontFamily: fonts.body, color: colors.muted, marginTop: 2 },
  tabs: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.white,
    paddingBottom: 8,
  },
  tab: { flex: 1, alignItems: "center", paddingVertical: 12 },
  tabText: { fontFamily: fonts.bodyMedium, color: colors.muted },
  tabTextActive: { color: colors.teal },
  suggestion: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  suggestionText: { fontFamily: fonts.body, color: colors.navy },
  error: { color: colors.danger, fontFamily: fonts.body, marginTop: 10 },
  address: { fontFamily: fonts.displaySemi, fontSize: 16, color: colors.navy, marginBottom: 4 },
  total: { fontFamily: fonts.display, fontSize: 32, color: colors.teal, marginBottom: 6 },
  comparePick: { flexDirection: "row", gap: 12, marginTop: 10 },
  pick: { fontFamily: fonts.bodyMedium, color: colors.muted },
  pickOn: { color: colors.teal },
  delete: { fontFamily: fonts.bodyMedium, color: colors.coral, marginLeft: "auto" },
  compareHead: { flexDirection: "row", marginTop: 8 },
  compareRow: { flexDirection: "row", paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  compareLabel: { flex: 1.1, fontFamily: fonts.body, color: colors.muted },
  compareCol: { flex: 1, fontFamily: fonts.bodyMedium, color: colors.navy },
});
