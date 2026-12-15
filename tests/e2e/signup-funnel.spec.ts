import { expect, test, type Page } from "@playwright/test";

// Home-page free-account pitch and the shorter sign-up form. Every Supabase,
// CRM and provider call is intercepted; no account is created anywhere.
const user = {
  id: "00000000-0000-4000-8000-000000000515", aud: "authenticated", role: "authenticated",
  email: "first-five@example.test", email_confirmed_at: "2026-01-01T00:00:00Z",
  app_metadata: { provider: "email", providers: ["email"] }, identities: [],
  user_metadata: { name: "Sample Buyer", phone: null, agent: "Team" },
  created_at: "2026-01-01T00:00:00Z",
};
type Call = { path: string; method: string; body: any };

async function fixture(page: Page) {
  const calls: Call[] = [];
  let signedIn = false;
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    let body: any = null;
    try { body = request.postDataJSON(); } catch { /* GET, or an asset. */ }
    const json = (value: unknown, status = 200) => route.fulfill({
      status, contentType: "application/json", body: JSON.stringify(value),
    });
    if (url.pathname.includes("/auth/v1/")) {
      calls.push({ path: url.pathname, method: request.method(), body });
      if (url.pathname.endsWith("/signup") || url.pathname.endsWith("/token")) {
        signedIn = true;
        return json({ access_token: "signup-funnel-session", refresh_token: "signup-funnel-refresh",
          expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: "bearer", user });
      }
      if (url.pathname.endsWith("/user") && signedIn) return json(user);
      return json({ message: "No session" }, 401);
    }
    if (url.pathname.includes("/rest/v1/")) {
      calls.push({ path: url.pathname, method: request.method(), body });
      if (url.pathname.endsWith("/profiles")) return json({
        id: user.id, name: "Sample Buyer", email: user.email, phone: null, agent: "Team", created_at: user.created_at,
      });
      return json([]);
    }
    if (url.pathname.startsWith("/api/")) {
      calls.push({ path: url.pathname, method: request.method(), body });
      if (url.pathname === "/api/profile/complete-registration") return json({ ok: true });
      if (url.pathname === "/api/leads/account-event") return json({ ok: true }, 202);
      if (url.pathname === "/api/profile/status") return json({ hasDateOfBirth: false });
      return json({});
    }
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.abort();
    return route.continue();
  });
  return calls;
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  test(`home pitch fits and lists only real features at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await fixture(page);
    await page.goto("/");
    const pitch = page.getByTestId("free-account-pitch");
    await expect(pitch).toBeVisible();
    await expect(pitch.getByRole("heading", { name: "Make a free account to keep your numbers" })).toBeVisible();
    await expect(pitch).toContainText("Save every Florida home you check");
    await expect(pitch).toContainText("top 3 carrier insurance quotes");
    await expect(pitch).not.toContainText(/rate alert/i);
    await expect(page.getByTestId("button-create-free-account")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("create free account: phone and date of birth are optional and the first-touch source is sent", async ({ page }) => {
  const calls = await fixture(page);
  await page.goto("/?utm_source=tiktok&utm_medium=social&utm_campaign=launch_dec14");
  await page.getByTestId("button-create-free-account").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Create your free Havo account" })).toBeVisible();
  await expect(dialog).not.toContainText("Welcome back");
  await expect(dialog.getByText("Cell Phone (optional)")).toBeVisible();
  await expect(dialog.getByText("Date of Birth (optional)")).toBeVisible();
  await expect(dialog.getByRole("checkbox")).not.toBeChecked();

  await dialog.getByRole("tab", { name: "Sign In" }).click();
  await expect(dialog.getByRole("heading", { name: "Welcome back to Havo" })).toBeVisible();
  await dialog.getByRole("tab", { name: "Create Account" }).click();
  await expect(dialog.getByRole("heading", { name: "Create your free Havo account" })).toBeVisible();

  await page.locator("#reg-name").fill("Sample Buyer");
  await page.locator("#reg-email").fill(user.email);
  await page.locator("#reg-password").fill("Fixture-only-password-515");
  await page.locator("#reg-confirm").fill("Fixture-only-password-515");
  await dialog.getByRole("button", { name: "Create Account", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const signup = calls.find(call => call.path.endsWith("/auth/v1/signup"));
  expect(signup?.body.data.phone).toBeNull();
  expect(signup?.body.data.signup_attribution).toMatchObject({
    utm_source: "tiktok", utm_medium: "social", utm_campaign: "launch_dec14", landing_path: "/",
  });
  const registration = calls.find(call => call.path === "/api/profile/complete-registration");
  expect(registration?.body.dateOfBirth).toBeUndefined();
  expect(registration?.body.marketingConsent).toBe(false);
  await expect.poll(() => calls.some(call => call.path === "/api/leads/account-event"
    && call.body?.event === "account_created")).toBe(true);
});

test("a partly typed phone is still rejected", async ({ page }) => {
  const calls = await fixture(page);
  await page.goto("/");
  await page.getByTestId("button-create-free-account").click();
  await page.locator("#reg-name").fill("Sample Buyer");
  await page.locator("#reg-email").fill(user.email);
  await page.locator("#reg-phone").fill("55555");
  await page.locator("#reg-password").fill("Fixture-only-password-515");
  await page.locator("#reg-confirm").fill("Fixture-only-password-515");
  await page.getByRole("dialog").getByRole("button", { name: "Create Account", exact: true }).click();
  await expect(page.getByText("Please enter a valid 10-digit cell number, or leave it blank.")).toBeVisible();
  expect(calls.some(call => call.path.endsWith("/auth/v1/signup"))).toBe(false);
});
