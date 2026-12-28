import { useEffect, useState } from "react";
import {MARKETING_CONSENT_TEXT} from "@shared/marketing-consent";
import { useLocation } from "wouter";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  login,
  getSession,
  normalizeDateOfBirth,
  register,
  requestPasswordReset,
} from "@/lib/auth";
import { identifyUser, trackEvent } from "@/lib/posthog";
import { firstTouchAnalyticsProps, readFirstTouch } from "@/lib/signup-attribution";
import { useAuth } from "@/context/auth-context";

// Default agent assigned to every newly-registered user. Routed to
// Christian Tateo's FUB account by the server (see
// createFollowUpBossContact in server/routes.ts, which maps "Team"
// → Christian → FUB_AGENT_IDS[1]). The full agent-picker UI is
// hidden for now per product decision; this single default keeps
// all new leads flowing into the same FUB destination.
const DEFAULT_AGENT_NAME = "Team";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface AuthDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultTab?: "signin" | "register";
  /** Called after auth succeeds and the in-memory session is ready. Useful
   *  for replaying a protected action without racing the dialog close. */
  onAuthenticated?: () => void;
  /** Most registrations go to the dashboard. Protected inline actions stay
   *  on the current page so their queued action can finish. */
  redirectAfterRegister?: boolean;
  /** "estimate" (default) when opened from a quote to save it; "general"
   *  when opened from the home page's free-account pitch. */
  registerCopy?: "estimate" | "general";
  /** Results-screen reason for the account. Email and password stay the
   * sign-up path; this only changes the heading so the reason is obvious. */
  signupIntent?: "save" | "email" | "alert";
}

export default function AuthDialog({
  open,
  onOpenChange,
  defaultTab = "signin",
  onAuthenticated,
  redirectAfterRegister = true,
  registerCopy = "estimate",
  signupIntent,
}: AuthDialogProps) {
  const { refresh } = useAuth();
  const [, setLocation] = useLocation();

  // "tabs" = normal Sign In / Create Account; "forgot" = reset-request view.
  const [mode, setMode] = useState<"tabs" | "forgot">("tabs");
  // The active tab drives the heading, so "Create Account" never says
  // "Welcome back". Each time the dialog opens it starts on defaultTab.
  const [tab, setTab] = useState<"signin" | "register">(defaultTab);
  useEffect(() => {
    if (open) setTab(defaultTab);
  }, [open, defaultTab]);

  // Sign-in state
  const [siEmail, setSiEmail] = useState("");
  const [siPassword, setSiPassword] = useState("");
  const [siError, setSiError] = useState("");
  const [siLoading, setSiLoading] = useState(false);

  // Register state
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [marketingConsent,setMarketingConsent]=useState(false);
  const [regDateOfBirth, setRegDateOfBirth] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirm, setRegConfirm] = useState("");
  const [regError, setRegError] = useState("");
  const [regLoading, setRegLoading] = useState(false);

  // Forgot-password state
  const [fpEmail, setFpEmail] = useState("");
  const [fpError, setFpError] = useState("");
  const [fpLoading, setFpLoading] = useState(false);
  const [fpSent, setFpSent] = useState(false);

  function formatPhone(raw: string) {
    const d = raw.replace(/\D/g, "").slice(0, 10);
    if (d.length <= 3) return d;
    if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
    return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  }

  // Reset transient view state whenever the dialog closes so it always
  // re-opens on the tabs view with a clean forgot-password form.
  function handleOpenChange(next: boolean) {
    if (!next) {
      setMarketingConsent(false);
      setMode("tabs");
      setFpEmail(""); setFpError(""); setFpSent(false);
    }
    onOpenChange(next);
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setSiError("");
    if (!EMAIL_RE.test(siEmail.trim())) {
      setSiError("Please enter a valid email address.");
      return;
    }
    setSiLoading(true);
    const result = await login(siEmail, siPassword);
    setSiLoading(false);
    if (!result.ok) { setSiError(result.error || "Login failed."); return; }
    trackEvent("account_signed_in");
    const signedIn = getSession();
    if (signedIn?.id) identifyUser(signedIn.id);
    refresh();
    if (getSession()) onAuthenticated?.();
    handleOpenChange(false);
    // reset
    setSiEmail(""); setSiPassword("");
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setRegError("");
    if (!regName.trim()) { setRegError("Please enter your name."); return; }
    if (!EMAIL_RE.test(regEmail.trim())) {
      setRegError("Please enter a valid email address.");
      return;
    }
    // Phone and date of birth are optional here. A partly typed phone is
    // still rejected so a typo never reaches the CRM.
    const phoneDigits = regPhone.replace(/\D/g, "");
    if (phoneDigits.length > 0 && phoneDigits.length < 10) { setRegError("Please enter a valid 10-digit cell number, or leave it blank."); return; }
    if (regDateOfBirth && !normalizeDateOfBirth(regDateOfBirth)) {
      setRegError("Please enter a valid date of birth, or leave it blank.");
      return;
    }
    if (regPassword.length < 8) { setRegError("Password must be at least 8 characters."); return; }
    if (regPassword !== regConfirm) { setRegError("Passwords do not match."); return; }
    // Agent picker hidden for now — all new accounts default to the
    // FUB-routed "Team" assignment. See DEFAULT_AGENT_NAME above.
    setRegLoading(true);
    const firstTouch = readFirstTouch();
    const result = await register(regName, regEmail, regPassword, {
      phone: phoneDigits || undefined,
      dateOfBirth: regDateOfBirth || undefined,
      agent: DEFAULT_AGENT_NAME,
      marketingConsent,
      signupAttribution: firstTouch,
    });
    setRegLoading(false);
    if (result.accountCreated) {
      // Count the sign-up even when email confirmation is still pending.
      const props = firstTouchAnalyticsProps(firstTouch);
      if (result.userId) identifyUser(result.userId, props);
      trackEvent("account_created", props);
    }
    if (!result.ok) { setRegError(result.error || "Registration failed."); return; }
    refresh();
    if (getSession()) onAuthenticated?.();
    handleOpenChange(false);
    // reset
    setRegName(""); setRegEmail(""); setRegPhone(""); setRegDateOfBirth(""); setRegPassword(""); setRegConfirm("");
    // Free access — no payment step. Drop the new user straight into their
    // dashboard so they can start running quotes right away.
    if (redirectAfterRegister && getSession() && !/^\/(estimate|cash-buy|refinance|insurance|seller)(?:\/|$)/.test(window.location.pathname)) setLocation("/dashboard");
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    setFpError("");
    if (!EMAIL_RE.test(fpEmail.trim())) {
      setFpError("Please enter a valid email address.");
      return;
    }
    setFpLoading(true);
    const result = await requestPasswordReset(fpEmail);
    setFpLoading(false);
    if (!result.ok) { setFpError(result.error || "Something went wrong. Please try again."); return; }
    // Generic success — never reveal whether the email exists.
    setFpSent(true);
  }

  function backToSignIn() {
    setMode("tabs");
    setFpError(""); setFpSent(false);
  }

  // A dialog opened from a quote (defaultTab="register") keeps its
  // save-this-estimate wording; one opened from Log In shows plain copy.
  const estimateCopy = defaultTab === "register" && registerCopy === "estimate";
  const intentTitle = signupIntent === "save"
    ? "Save and compare this home"
    : signupIntent === "email"
      ? "Email me this breakdown"
      : signupIntent === "alert"
        ? "Alert me if rates drop"
        : null;
  const intentDescription = signupIntent === "save"
    ? "Create a free account and this home stays on your dashboard next to the next one you check. Your draft stays on this page. Phone, date of birth, and marketing texts are optional."
    : signupIntent === "email"
      ? "Create a free account and we'll open an email with this planning estimate addressed to you. The full breakdown is saved on the account. Phone, date of birth, and marketing texts are optional."
      : signupIntent === "alert"
        ? "Create a free account to save this home and email you when a Havo rate check finds a lower rate. Insurance quotes stay on the home so you can rerun them. Phone, date of birth, and marketing texts are optional."
        : null;
  const title = mode === "forgot"
    ? "Reset your password"
    : tab === "register"
      ? intentTitle ?? (estimateCopy
        ? "Create a free account to save this estimate"
        : "Create your free Havo account")
      : "Welcome back to Havo";

  const description = mode === "forgot"
    ? "Enter your email and we'll send you a password reset link."
    : tab === "register"
      ? intentDescription ?? (estimateCopy
        ? "Run your first quote free, no sign-up needed. Create an account for another address or quote type, or to save, download, share, email, and request live carrier quotes. Your current draft stays here. Marketing consent is optional."
        : "Save the homes you check, come back to your carrier quotes, and download or share your estimates. Free, with no credit card.")
      : "Sign in to save, download, and revisit your property scenarios.";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {mode === "forgot" ? (
          /* ── Forgot password ── */
          <div className="mt-4">
            {fpSent ? (
              <div className="space-y-4">
                <Alert className="py-3">
                  <AlertDescription>
                    If an account exists for this email, a password reset link has been sent.
                  </AlertDescription>
                </Alert>
                <Button type="button" variant="outline" className="w-full" onClick={backToSignIn}>
                  Back to Sign In
                </Button>
              </div>
            ) : (
              <form onSubmit={handleForgot} className="space-y-4">
                <div className="space-y-1">
                  <Label htmlFor="fp-email">Email</Label>
                  <Input
                    id="fp-email"
                    name="email"
                    type="email"
                    placeholder="you@example.com"
                    value={fpEmail}
                    onChange={e => setFpEmail(e.target.value)}
                    required
                    autoComplete="username"
                  />
                </div>
                {fpError && (
                  <Alert variant="destructive" className="py-2">
                    <AlertDescription>{fpError}</AlertDescription>
                  </Alert>
                )}
                <Button type="submit" className="w-full" disabled={fpLoading}>
                  {fpLoading ? "Sending…" : "Send Reset Link"}
                </Button>
                <button
                  type="button"
                  onClick={backToSignIn}
                  className="block w-full text-center text-xs text-muted-foreground hover:text-foreground"
                >
                  Back to Sign In
                </button>
              </form>
            )}
          </div>
        ) : (
          <Tabs value={tab} onValueChange={value => setTab(value === "register" ? "register" : "signin")} className="mt-2">
            <TabsList className="grid grid-cols-2 w-full">
              <TabsTrigger value="signin">Sign In</TabsTrigger>
              <TabsTrigger value="register">Create Account</TabsTrigger>
            </TabsList>

            {/* ── Sign In ── */}
            <TabsContent value="signin" className="mt-4">
              <form onSubmit={handleSignIn} className="space-y-4">
                <div className="space-y-1">
                  <Label htmlFor="si-email">Email</Label>
                  <Input
                    id="si-email"
                    name="email"
                    type="email"
                    placeholder="you@example.com"
                    value={siEmail}
                    onChange={e => setSiEmail(e.target.value)}
                    required
                    autoComplete="username"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="si-password">Password</Label>
                  <Input
                    id="si-password"
                    name="password"
                    type="password"
                    placeholder="••••••••"
                    value={siPassword}
                    onChange={e => setSiPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => { setMode("forgot"); setFpEmail(siEmail); }}
                  className="block text-left text-xs text-primary hover:underline"
                >
                  Forgot Password?
                </button>
                {siError && (
                  <Alert variant="destructive" className="py-2">
                    <AlertDescription>{siError}</AlertDescription>
                  </Alert>
                )}
                <Button type="submit" className="h-12 w-full text-base" disabled={siLoading}>
                  {siLoading ? "Signing in…" : "Sign In"}
                </Button>
              </form>
            </TabsContent>

            {/* ── Create Account ── */}
            <TabsContent value="register" className="mt-4">
              <form onSubmit={handleRegister} className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Name, email, and a password are enough. Phone and date of birth can wait.
                </p>
                <div className="space-y-1">
                  <Label htmlFor="reg-name">Full Name</Label>
                  <Input
                    id="reg-name"
                    autoFocus={tab === "register"}
                    name="name"
                    type="text"
                    placeholder="Jane Smith"
                    value={regName}
                    onChange={e => setRegName(e.target.value)}
                    required
                    autoComplete="name"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="reg-email">Email</Label>
                  <Input
                    id="reg-email"
                    name="email"
                    type="email"
                    placeholder="you@example.com"
                    value={regEmail}
                    onChange={e => setRegEmail(e.target.value)}
                    required
                    autoComplete="email"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="reg-password">Password</Label>
                  <Input
                    id="reg-password"
                    name="new-password"
                    type="password"
                    placeholder="At least 8 characters"
                    value={regPassword}
                    onChange={e => setRegPassword(e.target.value)}
                    required
                    autoComplete="new-password"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="reg-confirm">Confirm Password</Label>
                  <Input
                    id="reg-confirm"
                    name="new-password"
                    type="password"
                    placeholder="••••••••"
                    value={regConfirm}
                    onChange={e => setRegConfirm(e.target.value)}
                    required
                    autoComplete="new-password"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Your browser or phone may ask if you want to save this login.
                </p>
                <div className="space-y-1">
                  <Label htmlFor="reg-phone">Cell Phone <span className="font-normal text-muted-foreground">(optional)</span></Label>
                  <Input
                    id="reg-phone"
                    name="tel"
                    type="tel"
                    placeholder="(555) 000-0000"
                    value={regPhone}
                    onChange={e => setRegPhone(formatPhone(e.target.value))}
                    autoComplete="tel"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="reg-date-of-birth">Date of Birth <span className="font-normal text-muted-foreground">(optional)</span></Label>
                  <Input
                    id="reg-date-of-birth"
                    name="bday"
                    type="date"
                    min="1900-01-01"
                    max={new Date().toISOString().slice(0, 10)}
                    value={regDateOfBirth}
                    onChange={e => setRegDateOfBirth(e.target.value)}
                    autoComplete="bday"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Only needed for live carrier quotes. We'll ask for it then if you skip it now.
                  </p>
                </div>
                <label className="flex gap-2 text-xs"><input type="checkbox" checked={marketingConsent} onChange={e=>setMarketingConsent(e.target.checked)}/><span>{MARKETING_CONSENT_TEXT}</span></label>
                {/* Agent picker intentionally hidden for now — every
                    new account is auto-assigned to the FUB-routed
                    "Team" default. The picker UI and AGENTS list are
                    kept in source for future re-enablement; users can
                    also change their assigned agent later from
                    /settings, which is left untouched. */}
                {regError && (
                  <Alert variant="destructive" className="py-2">
                    <AlertDescription>{regError}</AlertDescription>
                  </Alert>
                )}
                <Button type="submit" className="h-12 w-full text-base" disabled={regLoading}>
                  {regLoading ? "Creating account…" : "Create Account"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
