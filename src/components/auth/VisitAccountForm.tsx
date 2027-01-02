import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { sellerAccess, authMessage, sellerFields } from "@/lib/seller-auth";

// Keep the selected property/collection in the parent. No passwords or customer
// details travel through a URL or persistent browser storage.
export function VisitAccountForm({ onAuthenticated }: { onAuthenticated: () => void }) {
  const [details, setDetails] = useState({ name: "", phone: "", email: "" });
  const [step, setStep] = useState<"details" | "signup" | "signin">("details");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (step === "details") {
      const result = sellerFields.safeParse({
        full_name: details.name, phone: details.phone, email: details.email, password: "placeholder",
      });
      if (!result.success) {
        setError(result.error.issues[0]?.message ?? "Check your contact details.");
        return;
      }
      setStep("signup");
      return;
    }
    setBusy(true);
    try {
      await sellerAccess(step, details.email, password, details.name, details.phone, "buyer");
      setPassword("");
      onAuthenticated();
    } catch (err) {
      const message = authMessage(err, "Could not continue. Check your details and try again.");
      setError(message.includes("account type") ? "This account is not a Seeker account. Sign in with your existing Seeker email or contact Nimra for help. Your existing account has not been changed." : message);
      if (step === "signup" && message.includes("already uses this email")) {
        setPassword("");
        setStep("signin");
      }
    } finally { setBusy(false); }
  }
  return <form className="space-y-3" onSubmit={(event) => void submit(event)}>
    {step !== "signin" && <>
      <label className="block space-y-1 text-sm font-medium">Full name
        <Input required autoComplete="name" maxLength={100} value={details.name}
          onChange={(event) => setDetails({ ...details, name: event.target.value })} />
      </label>
      <label className="block space-y-1 text-sm font-medium">Mobile number
        <Input required inputMode="tel" autoComplete="tel" value={details.phone}
          onChange={(event) => setDetails({ ...details, phone: event.target.value })} />
      </label>
    </>}
    <label className="block space-y-1 text-sm font-medium">Email
      <Input required type="email" autoComplete="email" maxLength={255} value={details.email}
        onChange={(event) => setDetails({ ...details, email: event.target.value })} />
    </label>
    {step !== "details" && <label className="block space-y-1 text-sm font-medium">
      {step === "signup" ? "Create password" : "Password"}
      <PasswordInput required label={step === "signup" ? "Create password" : "Password"}
        value={password} onChange={(event) => setPassword(event.target.value)}
        minLength={step === "signup" ? 8 : undefined}
        autoComplete={step === "signup" ? "new-password" : "current-password"} />
    </label>}
    <p className="text-xs text-muted-foreground">
      {step === "signin" ? "Sign in to your existing Seeker account." :
        step === "signup" ? "Create your Seeker account to track your visits. Use at least 8 characters." :
          "A Seeker account is required to schedule and track free visits."}
    </p>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button className="w-full" type="submit" disabled={busy}>
      {busy ? "Please wait…" : step === "details" ? "Schedule a visit" : step === "signup" ? "Create account and continue" : "Sign in and continue"}
    </Button>
    <button type="button" disabled={busy} className="w-full text-sm font-medium text-primary underline"
      onClick={() => { setError(""); setPassword(""); setStep(step === "signin" ? "details" : "signin"); }}>
      {step === "signin" ? "New to Nimra? Create an account" : "Already have an account? Sign in"}
    </button>
  </form>;
}
