import { useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Search, LayoutDashboard, LogIn, Check, UserPlus } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import AuthDialog from "@/components/ui/auth-dialog";
import { useGooglePlaces } from "@/hooks/use-google-places";

function LoginOrDashboardButton() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const [open, setOpen] = useState(false);

  if (user) {
    return (
      <Button
        variant="outline"
        className="bg-white/10 border-white/30 text-white hover:bg-white/20 hover:text-white gap-2"
        onClick={() => setLocation("/dashboard")}
      >
        <LayoutDashboard className="h-4 w-4" />
        Go to My Dashboard
      </Button>
    );
  }

  return (
    <>
      <Button
        variant="outline"
        className="bg-white/10 border-white/30 text-white hover:bg-white/20 hover:text-white gap-2"
        onClick={() => setOpen(true)}
      >
        <LogIn className="h-4 w-4" />
        Log In / Create Account
      </Button>
      <AuthDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

// Only features that exist today. Rate-drop alerts are not listed: their
// checks run only when an admin triggers them, so they are not yet automatic.
const FREE_ACCOUNT_BENEFITS = [
  "Save every Florida home you check, with its full monthly cost",
  "Come back to your top 3 carrier insurance quotes without starting over",
  "Download and share your estimates as PDFs",
];

function FreeAccountPitch() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"signin" | "register">("register");
  if (user) return <LoginOrDashboardButton />;
  return (
    <div
      data-testid="free-account-pitch"
      className="mx-auto max-w-xl rounded-2xl bg-background p-5 text-left shadow-lg sm:p-6"
    >
      <h2 className="font-display text-xl font-bold text-foreground sm:text-2xl">
        Make a free account to keep your numbers
      </h2>
      <ul className="mt-3 space-y-2">
        {FREE_ACCOUNT_BENEFITS.map(benefit => (
          <li key={benefit} className="flex items-start gap-2 text-sm text-foreground/80 sm:text-base">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>{benefit}</span>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button
          type="button"
          data-testid="button-create-free-account"
          className="h-12 rounded-xl bg-secondary px-6 text-base font-semibold text-white hover:bg-secondary/90 gap-2"
          onClick={() => { setTab("register"); setOpen(true); }}
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Create free account
        </Button>
        <p className="text-sm text-foreground/70">
          Already have one?{" "}
          <button
            type="button"
            className="font-semibold text-primary underline-offset-2 hover:underline"
            onClick={() => { setTab("signin"); setOpen(true); }}
          >
            Log in
          </button>
        </p>
      </div>
      <p className="mt-3 text-xs text-foreground/60">Free. No credit card. Your phone number is optional.</p>
      <AuthDialog open={open} onOpenChange={setOpen} defaultTab={tab} registerCopy="general" />
    </div>
  );
}

export default function HeroSection() {
  const [, setLocation] = useLocation();
  const { bindInputRef, inputRef } = useGooglePlaces({
    onPlaceSelected: place => {
      setLocation(`/select-service?address=${encodeURIComponent(place.formatted_address)}`);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = inputRef.current?.value?.trim();
    if (!val) return;
    setLocation(`/select-service?address=${encodeURIComponent(val)}`);
  };

  return (
    <section className="relative min-h-[100vh] flex items-center justify-center py-16">
      <div className="absolute inset-0 bg-gradient-to-br from-primary via-primary/90 to-primary/70">
        <div className="absolute inset-0 bg-black/30" />
      </div>

      <div className="relative z-10 w-full max-w-2xl mx-auto px-4 text-center">
        <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold text-white mb-4 leading-tight">
          <span className="block">100% Free</span>
          See the real cost of any Florida home — before you sign anything
        </h1>
        <p className="text-lg md:text-xl text-white/80 mb-10">
          Run your first quote free, no sign-up needed. See mortgage, property taxes, insurance, and flood estimates before sharing personal details.
        </p>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3 max-w-xl mx-auto">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground z-10 pointer-events-none" />
            <input
              aria-label="Florida property address"
              ref={bindInputRef}
              type="text"
              placeholder="Enter a property address..."
              className="w-full pl-10 pr-4 h-14 text-base rounded-xl bg-white border-0 shadow-lg outline-none focus:ring-2 focus:ring-secondary"
            />
          </div>
          <Button
            type="submit"
            size="lg"
            className="h-14 px-8 rounded-xl bg-secondary hover:bg-secondary/90 text-white font-semibold text-base shadow-lg"
          >
            Get Estimate
          </Button>
        </form>

        <div className="mt-8">
          <FreeAccountPitch />
        </div>
      </div>
    </section>
  );
}
