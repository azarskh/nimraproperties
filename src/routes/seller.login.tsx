import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { CONTACT, telHref, waHref } from "@/lib/constants";

export const Route = createFileRoute("/seller/login")({
  head: () => ({ meta: [{ title: "Seller account | Nimra Properties" }] }),
  component: SellerLogin,
});

function SellerLogin() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmationNeeded, setConfirmationNeeded] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setConfirmationNeeded(false);
    try {
      if (mode === "signup") {
        if (email.trim().toLowerCase() === CONTACT.email.toLowerCase()) {
          toast.error("This email is reserved for the administrator. Please use another email.");
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: { data: { full_name: fullName.trim(), phone: phone.trim() } },
        });
        if (error) throw error;
        if (!data.session) {
          setConfirmationNeeded(true);
          toast.error(
            "Email confirmation is enabled in Supabase. Email delivery must be configured before sellers can finish signing up.",
          );
          return;
        }
        toast.success("Your seller account is ready.");
        await navigate({ to: "/seller/dashboard" });
        return;
      }
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      await navigate({ to: "/seller/dashboard" });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not sign in. Check your details and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={mode === "signin" ? "Seller sign in" : "Create your seller account"}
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
          <Input
            id="seller-password"
            type="password"
            required
            minLength={8}
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <Button className="w-full" type="submit" disabled={busy}>
          {busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
        </Button>
      </form>
      {confirmationNeeded && (
        <p role="alert" className="mt-4 rounded-lg bg-gold-soft/60 p-3 text-sm text-foreground">
          Your account may have been created. Contact Nimra Properties before retrying, so we can
          check confirmation settings and avoid duplicate account attempts.
        </p>
      )}
      <p className="mt-5 text-center text-sm text-muted-foreground">
        {mode === "signin" ? "New to Nimra Properties? " : "Already have an account? "}
        <button
          type="button"
          className="font-medium text-primary underline underline-offset-4"
          onClick={() => {
            setMode(mode === "signin" ? "signup" : "signin");
            setConfirmationNeeded(false);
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

