import { useState } from "react";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { Button } from "@/components/ui/button";
import { resetCustomer } from "@/lib/seller.functions";
import { toast } from "sonner";
export function CustomerReset({ id, email }: { id: string; email: string }) {
  const [verified, verify] = useState(false),
    [password, set] = useState(""),
    [busy, wait] = useState(false);
  return (
    <details
      className="rounded-xl border bg-card p-4 text-sm"
      onToggle={(e) => {
        if (!e.currentTarget.open) {
          set("");
          verify(false);
        }
      }}
    >
      <summary className="cursor-pointer font-semibold text-primary">Account recovery</summary>
      <p className="my-3">
        Check identity independently. The supplied email and phone are unverified. This replaces the
        password for {email}.
      </p>
      {password ? (
        <div className="space-y-3">
          <p>Share privately. The user must change this password before accessing records.</p>
          <PasswordInput
            label="temporary password"
            aria-label="Temporary password"
            value={password}
            autoComplete="off"
            readOnly
          />
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(password);
                toast.success("Copied. Clear your clipboard after sharing.");
              } catch {
                toast.error("Select and copy the password manually.");
              }
            }}
          >
            Copy
          </Button>{" "}
          <Button onClick={() => set("")}>Dismiss</Button>
        </div>
      ) : (
        <>
          <label className="mb-3 flex gap-2">
            <input type="checkbox" checked={verified} onChange={(e) => verify(e.target.checked)} />I
            verified this person’s identity and their reset request.
          </label>
          <Button
            disabled={busy || !verified}
            onClick={async () => {
              if (!verified || busy || !confirm("Replace the current password for " + email + "?"))
                return;
              wait(true);
              try {
                const result = await resetCustomer({ data: { userId: id, verified: true } });
                set(result.password);
              } catch {
                toast.error("Unable to confirm the reset. Check account access before retrying.");
              } finally {
                wait(false);
                verify(false);
              }
            }}
          >
            Generate temporary password
          </Button>
        </>
      )}
    </details>
  );
}
