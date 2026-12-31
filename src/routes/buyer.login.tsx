import { supabase } from "@/integrations/supabase/client";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sellerAccess, authMessage } from "@/lib/seller-auth";
export const Route = createFileRoute("/buyer/login")({
  validateSearch: (s): { returnTo?: string | undefined; mode?: "register" | undefined } => ({
    mode: s["mode"] === "register" ? "register" : undefined,
    returnTo: typeof s["returnTo"] === "string" ? s["returnTo"] : undefined,
  }),
  component: Login,
  head: () => ({ meta: [{ title: "Seeker sign in | Nimra Properties" }] }),
});
function Login() {
  const { returnTo, mode: entryMode } = Route.useSearch();
  const [register, mode] = useState(entryMode === "register"),
    [busy, wait] = useState(false),
    [error, set] = useState("");
  const navigate = useNavigate();
  return (
    <AuthShell
      title={register ? "Create Seeker account" : "Seeker sign in"}
      description="Save homes and follow your enquiries."
    >
      <form
        className="mt-6 grid gap-4 text-sm font-medium"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          wait(true);
          set("");
          const data = new FormData(e.currentTarget),
            get = (key: string) => String(data.get(key) ?? "");
          try {
            await sellerAccess(
              register ? "signup" : "signin",
              get("email"),
              get("password"),
              get("name"),
              get("phone"),
              "buyer",
            );
            const kind = await supabase.rpc("customer_kind");
            if (kind.error) throw kind.error;
            if (kind.data !== "buyer") await navigate({ to: "/buyer/dashboard", replace: true });
            else
              window.location.replace(
                returnTo &&
                  /^\/(?:properties(?:\/[\w%-]+)?|saved|contact|about|services)?\/?(?:[?#].*)?$/.test(
                    returnTo,
                  ) &&
                  !returnTo.startsWith("//")
                  ? returnTo
                  : "/",
              );
          } catch (err) {
            set(
              authMessage(
                err,
                register ? "Could not create your account. Please try again." : undefined,
              ),
            );
          } finally {
            wait(false);
          }
        }}
      >
        {register && (
          <>
            <label>
              Full name
              <Input name="name" autoComplete="name" required maxLength={100} />
            </label>
            <label>
              Phone number
              <Input name="phone" type="tel" autoComplete="tel" required />
            </label>
          </>
        )}
        <label>
          Email
          <Input name="email" type="email" required autoComplete="email" />
        </label>
        <div>
          <label htmlFor="buyer-pass">Password</label>
          <PasswordInput
            key={String(register)}
            id="buyer-pass"
            label="password"
            required
            name="password"
            autoComplete={register ? "new-password" : "current-password"}
            minLength={register ? 8 : undefined}
          />
        </div>
        {register && (
          <p className="text-xs text-muted-foreground">
            Use at least 8 characters. Your phone and email remain unverified.
          </p>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <Button disabled={busy}>
          {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
        </Button>
        <Button
          type="button"
          variant="link"
          disabled={busy}
          onClick={() => {
            mode(!register);
            set("");
          }}
        >
          {register ? "Already registered? Sign in" : "Create Seeker account"}
        </Button>
        {!register && (
          <p className="text-center text-sm text-muted-foreground">
            Forgot your password?{" "}
            <Link to="/contact" className="font-medium text-primary underline">
              Contact Nimra for secure account recovery
            </Link>
          </p>
        )}
        <Link to="/properties" className="text-center underline">
          Browse without signing in
        </Link>
      </form>
    </AuthShell>
  );
}
