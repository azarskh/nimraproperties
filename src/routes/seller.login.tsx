import { CustomerPortalActivation,useCustomerPortalAccess } from "@/components/auth/CustomerPortalSwitch";
import { customerRoleFor,canActivatePortal,hasPortal,rememberCustomerPortal } from "@/lib/customer-access";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { sellerAccess, authMessage } from "@/lib/seller-auth";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CONTACT, telHref, waHref } from "@/lib/constants";
import { supabase } from "@/integrations/supabase/client";
import { visualPreview } from "@/lib/visual-preview";

export const Route = createFileRoute("/seller/login")({
  validateSearch: (input): { service?: string } =>
    typeof input["service"] === "string" && /^[a-z_]{1,32}$/.test(input["service"])
      ? { service: input["service"] }
      : {},
  head: () => ({ meta: [{ title: "Seller account | Nimra Properties" }] }),
  component: SellerLogin,
});

function SellerLogin() {
  const navigate = useNavigate();
  const { service } = Route.useSearch();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const portal=useCustomerPortalAccess();
  const activation=portal && canActivatePortal(portal.access,"seller");
  const continueToOwnerPage = useCallback(async () => {
    if (service === "photography") await navigate({ to: "/seller/photoshoots" });
    else if (service) await navigate({ to: "/seller/assistance", search: { service } });
    else await navigate({ to: "/seller/dashboard" });
  }, [navigate, service]);

  useEffect(() => {
    if (!service || visualPreview) return;
    let active = true;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (!active || !data.session) return;
      const kind = await customerRoleFor("seller");
      if (active && kind.data === "seller") await continueToOwnerPage();
    })().catch(() => {});
    return () => {
      active = false;
    };
  }, [continueToOwnerPage, service]);

  useEffect(()=>{if(portal?.access.dual_enabled&&hasPortal(portal.access,"seller")){rememberCustomerPortal(portal.id,"seller");void continueToOwnerPage();}},[portal?.id,portal?.access.owner,portal?.access.dual_enabled,continueToOwnerPage]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await sellerAccess(mode, email, password, fullName, phone);
      const access=await customerRoleFor("seller");
      if(access.data!=="seller" && access.data!=="locked") return;
      if (mode === "signup") toast.success("Your Owner account is ready.");
      await continueToOwnerPage();
    } catch (error) {
      toast.error(
        authMessage(
          error,
          mode === "signup" ? "We couldn't create your account. Please try again." : undefined,
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  if(activation)return <AuthShell title="Activate Owner profile" description="Use your existing Nimra account."><CustomerPortalActivation role="seller" onActivated={()=>void continueToOwnerPage()} /></AuthShell>;
  return (
    <AuthShell
      title={mode === "signin" ? "Owner sign in" : "Create your Owner account"}
      description={
        mode === "signin"
          ? "Sign in to manage your property submissions."
          : "Create an account to submit properties and track their review."
      }
    >
      <form onSubmit={submit} className="mt-6 space-y-4">
        {mode === "signup" && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="seller-name">Full name</Label>
              <Input
                id="seller-name"
                required
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="seller-phone">Phone number</Label>
              <Input
                id="seller-phone"
                required
                autoComplete="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
          </>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="seller-email">Email</Label>
          <Input
            id="seller-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="seller-password">Password</Label>
          <PasswordInput
            key={mode}
            label="password"
            id="seller-password"
            required
            minLength={mode === "signup" ? 8 : undefined}
            aria-describedby={mode === "signup" ? "seller-hint" : undefined}
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {mode === "signup" && (
          <p id="seller-hint" className="text-xs text-muted-foreground">
            Use at least 8 characters. Your email and phone are self-reported and remain unverified.
          </p>
        )}
        <Button className="w-full" type="submit" disabled={busy}>
          {busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
        </Button>
      </form>
      <p className="mt-5 text-center text-sm text-muted-foreground">
        {mode === "signin" ? "New to Nimra Properties? " : "Already have an account? "}
        <button
          type="button"
          disabled={busy}
          className="font-medium text-primary underline underline-offset-4"
          onClick={() => {
            setMode(mode === "signin" ? "signup" : "signin");
            setPassword("");
          }}
        >
          {mode === "signin" ? "Create an account" : "Sign in"}
        </button>
      </p>
      <p className="mt-4 border-t pt-4 text-center text-xs text-muted-foreground">
        Forgot your password? Contact us by{" "}
        <a
          className="font-medium text-primary underline"
          href={waHref(CONTACT.whatsappPhone)}
          target="_blank"
          rel="noreferrer"
        >
          WhatsApp
        </a>{" "}
        or{" "}
        <a className="font-medium text-primary underline" href={telHref(CONTACT.callPhone)}>
          phone
        </a>{" "}
        for account help.
      </p>
      <Link
        to="/list-property"
        className="mt-4 block text-center text-sm text-primary underline underline-offset-4"
      >
        Continue to property submission
      </Link>
    </AuthShell>
  );
}
