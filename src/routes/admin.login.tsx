import { rememberAdminActivity } from "@/lib/admin-inactivity";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { authMessage } from "@/lib/seller-auth";
import { callback, recovery } from "@/lib/admin-recovery";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin/login")({
  head: () => ({ meta: [{ title: "Admin sign in | Nimra Properties" }] }),
  component: AdminLogin,
});

function AdminLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const [forgot, setForgot] = useState(false);
  const [sent, setSent] = useState(false);

  async function requestLink(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const { error } = await recovery().auth.resetPasswordForEmail(email.trim(), {
        redirectTo: callback,
      });
      if (error) {
        toast.error(
          error.status === 429
            ? "Too many requests. Please wait before trying again."
            : "Email recovery is unavailable. Contact the project owner.",
        );
        return;
      }
      setSent(true);
    } catch {
      toast.error("Could not request a reset. Check your connection and browser storage.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    if (busy) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    setBusy(true);
    try {
      const { data: login, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      const { data: allowed, error: roleError } = await supabase.rpc("is_admin");
      if (roleError || !allowed) {
        await supabase.auth.signOut();
        toast.error("This account does not have administrator access.");
        return;
      }
      if (login.user) rememberAdminActivity(login.user.id);
      await navigate({ to: "/admin/dashboard" });
    } catch (error) {
      toast.error(authMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={forgot ? "Forgot your password?" : "Administrator sign in"}
      description={
        forgot
          ? "Open the reset email in this same browser and profile."
          : "Private access for Nimra Properties staff."
      }
    >
      {sent ? (
        <p role="status" className="mt-5 text-sm">
          If the account is eligible, check your inbox and spam folder for a reset link.
        </p>
      ) : (
        <form onSubmit={forgot ? requestLink : submit} className="mt-6 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="admin-email">Email</Label>
            <Input
              id="admin-email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          {!forgot && (
            <div className="space-y-1.5">
              <Label htmlFor="admin-password">Password</Label>
              <PasswordInput
                label="password"
                id="admin-password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Please wait…" : forgot ? "Send reset link" : "Sign in securely"}
          </Button>
        </form>
      )}
      <Button
        type="button"
        variant="link"
        className="mt-3 w-full"
        disabled={busy}
        onClick={() => {
          setPassword("");
          setSent(false);
          setForgot(!forgot);
        }}
      >
        {forgot ? "Back to sign in" : "Forgot password?"}
      </Button>
    </AuthShell>
  );
}
