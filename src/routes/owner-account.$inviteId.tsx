import { customerRoleFor,rememberCustomerPortal } from "@/lib/customer-access";
import { beginCustomerAuthentication, rememberCustomerActivity } from "@/lib/customer-inactivity";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { PublicLayout } from "@/components/public/PublicLayout";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createInvitedOwner } from "@/lib/owner-activation.functions";
import { visualPreview } from "@/lib/visual-preview";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/owner-account/$inviteId")({
  head: () => ({
    meta: [
      { title: "Secure Owner account setup | Nimra Properties" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: OwnerAccount,
});

function OwnerAccount() {
  const { inviteId } = Route.useParams();
  const navigate = Route.useNavigate();
  const recovery = inviteId === "recover";
  const [token, setToken] = useState<string | null>();
  const [existing, setExisting] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const fragment = location.hash.slice(1);
    const valid = recovery
      ? /^[a-zA-Z0-9_-]{32,128}$/.test(fragment)
      : /^[0-9a-f-]{36}$/i.test(inviteId) && /^[0-9a-f]{64}$/.test(fragment);
    setToken(valid ? fragment : null);
  }, [inviteId, recovery]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || waiting || visualPreview) return;
    const values = new FormData(event.currentTarget);
    const email = String(values.get("email") ?? "")
      .trim()
      .toLowerCase();
    const password = String(values.get("password") ?? "");
    setWaiting(true);
    setError("");
    const finishAuthentication = beginCustomerAuthentication();
    try {
      const session = await supabase.auth.getSession();
      if (session.error) throw session.error;
      if (
        session.data.session &&
        (recovery ? !recoveryVerified : session.data.session.user.email?.toLowerCase() !== email)
      ) {
        setError("Another session is signed in. Open this link in a private browser window.");
        return;
      }
      if (recovery) {
        if (!recoveryVerified) {
          const verified = await supabase.auth.verifyOtp({ type: "recovery", token_hash: token });
          if (verified.error) throw verified.error;
          const kind = await customerRoleFor("seller");
          if (kind.error || kind.data !== "seller") {
            await supabase.auth.signOut({ scope: "local" });
            throw new Error("Owner account required");
          }
          if (verified.data.user) rememberCustomerActivity(verified.data.user.id, "seller");
          setRecoveryVerified(true);
        }
        const updated = await supabase.auth.updateUser({ password });
        if (updated.error) {
          setError("Could not save that password. Choose a different password and try again.");
          return;
        }
      } else {
        if (!existing && !session.data.session) {
          const created = await createInvitedOwner({
            data: { invite: inviteId, token, email, password },
          });
          if (!created.done) {
            setError(
              "Could not complete setup. Check the email with Nimra or use the existing Owner account option.",
            );
            return;
          }
        }
        let freshOwnerId: string | undefined;
        if (!session.data.session) {
          const signed = await supabase.auth.signInWithPassword({ email, password });
          if (signed.error) throw signed.error;
          freshOwnerId = signed.data.user.id;
        }
        const claim = await supabase.rpc("claim_owner_account_invite", { invite: inviteId, token });
        if (claim.error) throw claim.error;
        const role = await customerRoleFor("seller");
        if(role.error || role.data!=="seller") throw new Error("Owner profile activation could not be verified");
        const linkedUser=await supabase.auth.getSession();
        const ownerId=linkedUser.data.session?.user.id;
        if(!ownerId) throw new Error("Owner sign-in required");
        if (freshOwnerId) rememberCustomerActivity(freshOwnerId, "seller");
        rememberCustomerPortal(ownerId,"seller");
        const listings = await supabase.rpc("my_listings");
        if (!listings.error && Array.isArray(listings.data)) {
          const drafts = listings.data.filter(
            (entry) =>
              entry &&
              typeof entry === "object" &&
              !Array.isArray(entry) &&
              entry["status"] === "draft" &&
              typeof entry["id"] === "string",
          );
          const draft = drafts.length === 1 ? drafts[0] : null;
          if (
            draft &&
            typeof draft === "object" &&
            !Array.isArray(draft) &&
            typeof draft["id"] === "string"
          ) {
            await navigate({
              to: "/seller/property/$propertyId",
              params: { propertyId: draft["id"] },
              replace: true,
            });
            return;
          }
        }
      }
      await navigate({ to: "/seller/dashboard", replace: true });
    } catch {
      setError(
        "Could not open this setup or recovery link. Check your details or ask Nimra for a fresh link.",
      );
    } finally {
      finishAuthentication();
      setWaiting(false);
    }
  }

  return (
    <PublicLayout>
      <main className="mx-auto max-w-lg px-4 py-10">
        <h1 className="text-3xl font-semibold text-primary">
          {recovery ? "Reset your Owner password" : "Set up your Owner account"}
        </h1>
        {visualPreview ? (
          <p className="mt-4">Account setup is unavailable in this preview.</p>
        ) : token === undefined ? (
          <p role="status" className="mt-4">
            Checking the link…
          </p>
        ) : !token ? (
          <p role="alert" className="mt-4">
            This link is incomplete. Ask Nimra for a fresh account link.
          </p>
        ) : (
          <form
            className="mt-5 space-y-4 rounded-xl border bg-card p-5"
            onSubmit={(event) => void submit(event)}
          >
            <p className="text-sm text-muted-foreground">
              {recovery
                ? "Choose a new password for your verified Owner account."
                : "Use the email you confirmed with Nimra. Your existing listings will be available after setup."}
            </p>
            {!recovery && (
              <label className="block space-y-1 text-sm">
                <span>Verified email</span>
                <Input name="email" type="email" maxLength={254} autoComplete="email" required />
              </label>
            )}
            <label className="block space-y-1 text-sm">
              <span>{existing ? "Current password" : "New password"}</span>
              <PasswordInput
                label={existing ? "Current password" : "New password"}
                name="password"
                autoComplete={existing ? "current-password" : "new-password"}
                minLength={existing ? 1 : 8}
                maxLength={72}
                required
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" disabled={waiting}>
              {waiting
                ? "Please wait…"
                : recovery
                  ? "Save new password"
                  : existing
                    ? "Sign in and connect Owner listings"
                    : "Create Owner account"}
            </Button>
            {!recovery && (
              <button
                type="button"
                className="block text-sm text-primary underline"
                disabled={waiting}
                onClick={() => {
                  setExisting(!existing);
                  setError("");
                }}
              >
                {existing ? "Set up a new Owner account" : "Use my existing Nimra account"}
              </button>
            )}
          </form>
        )}
        <Link to="/seller/login" className="mt-5 inline-flex text-sm text-primary underline">
          Go to Owner sign-in
        </Link>
      </main>
    </PublicLayout>
  );
}
