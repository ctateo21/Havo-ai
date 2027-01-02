import { supabase, supabaseReady } from "./supabase";
import { loadLocalHomes, saveLocalHomes, type SavedHome } from "./storage";

function rowToHome(row: Record<string, unknown>): SavedHome {
  const price = Number(row.price) || 0;
  const monthly = Number(row.monthly_payment) || 0;
  return {
    id: String(row.id),
    address: String(row.full_address || row.address || ""),
    savedAt: String(row.saved_at || row.updated_at || new Date().toISOString()),
    price,
    monthlyPayment: monthly,
    downPaymentPct: Number(row.down_payment_pct) || 5,
    interestRate: Number(row.interest_rate) || 0,
    loanType: String(row.loan_type || "conventional"),
    annualTaxes: Number(row.annual_taxes) || 0,
    annualHOIns: Number(row.annual_ho_ins) || 0,
    annualFloodIns: Number(row.annual_flood_ins) || 0,
    hoaMonthly: Number(row.hoa_monthly) || 0,
    propertyType: typeof row.property_type === "string" ? row.property_type : undefined,
    occupancyType:
      row.occupancy_type === "secondary" || row.occupancy_type === "investment"
        ? row.occupancy_type
        : "primary",
    breakdown: {
      principalAndInterest: 0,
      monthlyTax: (Number(row.annual_taxes) || 0) / 12,
      monthlyInsurance: (Number(row.annual_ho_ins) || 0) / 12,
      monthlyFlood: (Number(row.annual_flood_ins) || 0) / 12,
      mortgageInsurance: 0,
      hoaMonthly: Number(row.hoa_monthly) || 0,
    },
    photoUrl: typeof row.primary_photo_url === "string" ? row.primary_photo_url : undefined,
  };
}

export async function loadHomes(userId?: string | null): Promise<SavedHome[]> {
  const local = await loadLocalHomes();
  if (!userId || !supabaseReady) return local;
  const { data, error } = await supabase
    .from("purchase_scenarios")
    .select("*")
    .eq("user_id", userId)
    .order("saved_at", { ascending: false });
  if (error || !data) return local;
  const remote = data.map((row) => rowToHome(row as Record<string, unknown>));
  const byAddress = new Map<string, SavedHome>();
  for (const home of [...remote, ...local]) {
    const key = home.address.toLowerCase();
    if (!byAddress.has(key)) byAddress.set(key, home);
  }
  const merged = Array.from(byAddress.values());
  await saveLocalHomes(merged);
  return merged;
}

export async function persistHome(home: SavedHome, userId?: string | null) {
  const local = await loadLocalHomes();
  const next = [home, ...local.filter((h) => h.id !== home.id && h.address.toLowerCase() !== home.address.toLowerCase())];
  await saveLocalHomes(next);
  if (!userId || !supabaseReady) return next;
  const { error } = await supabase.from("purchase_scenarios").upsert(
    {
      id: home.id,
      user_id: userId,
      address: home.address,
      saved_at: home.savedAt,
      full_address: home.address,
      updated_at: new Date().toISOString(),
      price: home.price,
      monthly_payment: home.monthlyPayment,
      down_payment_pct: home.downPaymentPct,
      interest_rate: home.interestRate,
      loan_type: home.loanType,
      occupancy_type: home.occupancyType,
      annual_taxes: home.annualTaxes,
      annual_ho_ins: home.annualHOIns,
      annual_flood_ins: home.annualFloodIns,
      hoa_monthly: home.hoaMonthly,
      property_type: home.propertyType ?? null,
      primary_photo_url: home.photoUrl ?? null,
    },
    { onConflict: "id" },
  );
  if (error) console.warn("[havo] purchase_scenarios upsert", error.message);
  return next;
}

export async function removeHome(id: string, userId?: string | null) {
  const local = await loadLocalHomes();
  const next = local.filter((h) => h.id !== id);
  await saveLocalHomes(next);
  if (userId && supabaseReady) {
    await supabase.from("purchase_scenarios").delete().eq("id", id).eq("user_id", userId);
  }
  return next;
}
