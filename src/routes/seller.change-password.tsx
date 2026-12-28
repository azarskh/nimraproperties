import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { SellerAccountShell } from "@/components/seller/SellerAccountShell";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { Button } from "@/components/ui/button";
import { authMessage } from "@/lib/seller-auth";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/seller/change-password")({ component: ChangePassword });
function ChangePassword() {
  const [busy, setBusy] = useState(false);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const current = String(data.get("current") ?? ""),
      next = String(data.get("new") ?? ""),
      confirm = String(data.get("confirm") ?? "");
    if (next.length < 12)
      return void toast.error("Use at least 12 characters for your new password.");
    if (next !== confirm) return void toast.error("The new passwords do not match.");
    setBusy(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user?.email) throw new Error("Session expired");
      const verified = await supabase.auth.signInWithPassword({
        email: user.email,
        password: current,
      });
      if (verified.error || verified.data.user?.id !== user.id)
        throw verified.error ?? new Error("Current password is incorrect");
      const updated = await supabase.auth.updateUser({ password: next });
      if (updated.error) throw updated.error;
      form.reset();
      toast.success("Password updated.");
    } catch (error) {
      toast.error(
        authMessage(error, "Could not change your password. Check your current password."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <SellerAccountShell>
      <h1 className="text-3xl font-semibold text-primary">Change Password</h1>
      <p className="mt-2 text-muted-foreground">
        Confirm your current password, then choose a new one.
      </p>
      <form
        className="mt-6 grid max-w-lg gap-4 rounded-xl border bg-card p-5"
        onSubmit={(event) => void save(event)}
      >
        <div>
          <label htmlFor="seller-current-password" className="text-sm font-medium">
            Current password
          </label>
          <PasswordInput
            id="seller-current-password"
            name="current"
            label="current password"
            autoComplete="current-password"
            required
            className="mt-1"
          />
        </div>
        <div>
          <label htmlFor="seller-new-password" className="text-sm font-medium">
            New password
          </label>
          <p className="text-xs text-muted-foreground">At least 12 characters.</p>
          <PasswordInput
            id="seller-new-password"
            name="new"
            label="new password"
            autoComplete="new-password"
            minLength={12}
            required
            className="mt-1"
          />
        </div>
        <div>
          <label htmlFor="seller-confirm-password" className="text-sm font-medium">
            Confirm new password
          </label>
          <PasswordInput
            id="seller-confirm-password"
            name="confirm"
            label="confirm new password"
            autoComplete="new-password"
            minLength={12}
            required
            className="mt-1"
          />
        </div>
        <Button disabled={busy}>{busy ? "Saving…" : "Change Password"}</Button>
      </form>
    </SellerAccountShell>
  );
}
