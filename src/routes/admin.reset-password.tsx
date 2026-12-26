import { PasswordInput } from "@/components/auth/PasswordInput";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";

import { Label } from "@/components/ui/label";
import { recovery, verifyRecovery } from "@/lib/admin-recovery";

export const Route = createFileRoute("/admin/reset-password")({
  head: () => ({
    meta: [
      { title: "Reset admin password | Nimra Properties" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const [stage, setStage] = useState<"checking" | "invalid" | "ready" | "done">("checking");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const check = useRef<Promise<boolean> | null>(null);
  useEffect(() => {
    let active = true;
    const url = new URL(window.location.href);
    const code = url.searchParams.get("code");
    window.history.replaceState(window.history.state, "", url.pathname);
    check.current ??= verifyRecovery(code ?? "").catch(() => false);
    void check.current.then((ok) => {
      if (active) setStage(ok ? "ready" : "invalid");
    });
    return () => {
      active = false;
    };
  }, []);
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || stage !== "ready") return;
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password !== form.get("confirm")) {
      setMessage("The passwords do not match.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const { error } = await recovery().auth.updateUser({ password });
      if (error) {
        if (error.status === 401 || error.status === 403) setStage("invalid");
        else setMessage("Choose a different, strong password or request a fresh link.");
        return;
      }
      setStage("done");
      await recovery()
        .auth.signOut()
        .catch(() => undefined);
    } catch {
      setMessage("Unable to confirm the change. Check your connection and try signing in.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthShell
      title={stage === "done" ? "Password updated" : "Reset admin password"}
      description={
        {
          checking: "Checking your recovery link…",
          invalid:
            "This link is invalid or expired. Request a new link and open it in the same browser and profile.",
          ready: "Choose a unique password of at least 12 characters.",
          done: "Sign in again with your new password.",
        }[stage]
      }
    >
      {stage === "ready" && (
        <form onSubmit={save} className="mt-6 space-y-4">
          {["password", "confirm"].map((name) => (
            <div key={name} className="space-y-1.5">
              <Label htmlFor={name}>
                {name === "password" ? "New password" : "Confirm new password"}
              </Label>
              <PasswordInput
                label={name === "password" ? "new password" : "password confirmation"}
                id={name}
                name={name}

                autoComplete="new-password"
                required
                minLength={12}
              />
            </div>
          ))}
          {message && (
            <p role="alert" className="text-sm text-destructive">
              {message}
            </p>
          )}
          <Button className="w-full" disabled={busy}>
            {busy ? "Saving…" : "Save new password"}
          </Button>
        </form>
      )}
      <Link className="mt-5 block text-center text-sm underline" to="/admin/login">
        Back to admin sign in
      </Link>
    </AuthShell>
  );
}
