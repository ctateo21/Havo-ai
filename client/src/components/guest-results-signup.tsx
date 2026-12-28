import { useState } from "react";
import { Bell, GitCompare, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import AuthDialog from "@/components/ui/auth-dialog";
import { useAuth } from "@/context/auth-context";
import { useToast } from "@/hooks/use-toast";
import { getSession } from "@/lib/auth";
import { authedFetch } from "@/lib/authed-fetch";
import { trackEvent } from "@/lib/posthog";

export type ResultsSignupIntent = "save" | "email" | "alert";

// The shared Button style is whitespace-nowrap and hug-content. These three
// labels are wider than a 320–390px card, so let them fill the card and wrap
// instead of widening the page. From sm up they hug the label again.
const resultsActionClass =
  "h-auto min-h-12 w-full min-w-0 max-w-full justify-start gap-2 whitespace-normal rounded-xl text-left text-base font-semibold leading-snug sm:w-fit";

type AlertRequest = {
  scenarioId: string;
  /** Rate on this estimate. The alert target is set a bit below it so the
   * email means a drop, not the rate the visitor is already looking at. */
  currentRate: number;
  loanType?: string;
  occupancy?: string;
  creditScore?: number;
};

type Props = {
  address: string;
  monthlyLabel: string | null;
  onSave?: () => Promise<void>;
  alert?: AlertRequest;
};

function alertTarget(currentRate: number): number | null {
  if (!Number.isFinite(currentRate) || currentRate <= 0.25 || currentRate > 25) return null;
  const target = Math.round((currentRate - 0.125) * 1000) / 1000;
  return target > 0 && target < currentRate ? target : null;
}

function emailBody(address: string, monthlyLabel: string | null): string {
  const monthly = monthlyLabel
    ? `Monthly housing, planning estimate: ${monthlyLabel}`
    : "The full monthly numbers are saved on your Havo account once property taxes finish loading.";
  return [
    `Havo breakdown for ${address}`,
    "",
    monthly,
    `Open it again: ${window.location.href}`,
    "",
    "Planning estimate only. Not a loan offer, property-tax bill, or insurance quote.",
    "Christian Tateo NMLS #1223755 · Barrett Financial Group NMLS #181106 · Equal Housing Lender.",
  ].join("\n");
}

export default function GuestResultsSignup({ address, monthlyLabel, onSave, alert }: Props) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [intent, setIntent] = useState<ResultsSignupIntent>("save");
  if (user) return null;

  const target = alert ? alertTarget(alert.currentRate) : null;

  function choose(next: ResultsSignupIntent) {
    setIntent(next);
    setOpen(true);
    trackEvent("results_signup_prompt_clicked", { intent: next });
  }

  async function afterAuth() {
    let saved = true;
    if (onSave) {
      try {
        await onSave();
      } catch {
        saved = false;
      }
    }
    if (intent === "email") {
      const email = getSession()?.email;
      if (email) {
        const href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`Havo breakdown: ${address}`)}&body=${encodeURIComponent(emailBody(address, monthlyLabel))}`;
        window.location.href = href;
      }
    }
    if (intent === "alert" && alert && target != null) {
      try {
        const response = await authedFetch("/api/property-alerts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scenarioId: alert.scenarioId,
            scenarioType: "purchase",
            alertType: "rate_drop",
            isActive: true,
            targetRate: target,
            propertyAddress: address,
            loanType: alert.loanType,
            loanTermYears: 30,
            occupancyType: alert.occupancy,
            creditScore: alert.creditScore,
          }),
        });
        if (!response.ok) throw new Error(await response.text());
        toast({
          title: "Rate alert is on",
          description: `We'll email you when a rate check comes in at or below ${target.toFixed(3)}%.`,
        });
      } catch {
        toast({
          title: "Account ready",
          description: "Your home is saved. Set the rate alert from your dashboard if it did not turn on just now.",
        });
      }
      return;
    }
    toast({
      title: saved ? "Saved to your free account" : "Account ready",
      description: saved
        ? intent === "email"
          ? "The breakdown is saved, and your email app should be open with a copy."
          : "This home is on your account. You can compare the next one beside it."
        : "This breakdown stays on the page. Save it again once the property-tax line finishes loading.",
    });
  }

  return (
    <section
      data-testid="guest-results-signup"
      className="w-full min-w-0 max-w-full rounded-xl border-2 border-secondary/50 bg-white p-4 shadow-sm sm:p-5"
    >
      <h2 className="font-display text-xl font-bold text-foreground">Keep this home</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Free. The breakdown stays on this screen while you create the account.
        {target != null && (
          <> Rate alert target for this estimate: {target.toFixed(3)}%.</>
        )}
      </p>
      <div className="mt-4 grid w-full min-w-0 grid-cols-1 gap-2">
        <Button
          type="button"
          data-testid="button-save-compare"
          className={`${resultsActionClass} bg-secondary text-white hover:bg-secondary/90`}
          onClick={() => choose("save")}
        >
          <GitCompare className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 text-pretty">Save &amp; compare this home</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          data-testid="button-email-breakdown"
          className={resultsActionClass}
          onClick={() => choose("email")}
        >
          <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 text-pretty">Email me this breakdown</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          data-testid="button-rate-alert"
          className={resultsActionClass}
          onClick={() => choose("alert")}
        >
          <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 text-pretty">Alert me if rates or insurance drop</span>
        </Button>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        Save keeps this home next to the next one you run. Email opens a copy in your mail app.
        The rate alert emails you when a Havo rate check finds a lower rate. Insurance quotes are saved with the home so you can rerun them. There is no separate insurance-price alert.
      </p>
      <AuthDialog
        open={open}
        onOpenChange={setOpen}
        defaultTab="register"
        registerCopy="estimate"
        signupIntent={intent}
        redirectAfterRegister={false}
        onAuthenticated={() => { void afterAuth(); }}
      />
    </section>
  );
}
