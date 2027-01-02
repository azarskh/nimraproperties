import { useState } from "react";
import { z } from "zod";
import { AdminContactActions } from "@/components/admin/AdminContactActions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { productionOrigin } from "@/lib/production-url";
import { prepareOwnerRecovery } from "@/lib/owner-activation.functions";
import { supabase } from "@/integrations/supabase/client";

const inviteResponse = z.object({
  id: z.string().uuid(),
  token: z.string().regex(/^[0-9a-f]{64}$/),
});

export function OwnerAccountAccess({
  id,
  user,
  name,
  email,
  phone,
  reload,
}: {
  id: string;
  user: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  reload: () => Promise<void>;
}) {
  const [verified, setVerified] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();

  async function prepare() {
    if (!verified || busy) return;
    if (
      link &&
      !window.confirm(
        "Prepare a replacement account link? Share the new link only with the intended verified Owner.",
      )
    )
      return;
    setNotice(undefined);
    setBusy(true);
    try {
      if (user) {
        const session = await supabase.auth.getSession();
        if (!session.data.session || session.error) throw Error();
        const result = await prepareOwnerRecovery({
          data: { target: user, verified: true },
          headers: { Authorization: `Bearer ${session.data.session.access_token}` },
        });
        setLink(`${productionOrigin}/owner-account/recover#${result.token}`);
      } else {
        const result = await supabase.rpc("admin_prepare_owner_account_invite", {
          contact: id,
          verified: true,
        });
        const parsed = inviteResponse.safeParse(result.data);
        if (result.error || !parsed.success) {
          const message = result.error?.message;
          setNotice({
            error: true,
            text:
              message?.startsWith("Resolve this duplicate") ||
              message?.startsWith("The email is associated")
                ? message
                : "Could not prepare setup. Check that this is a unique Owner contact with a verified email and mobile.",
          });
          return;
        }
        setLink(`${productionOrigin}/owner-account/${parsed.data.id}#${parsed.data.token}`);
      }
      setNotice({
        error: false,
        text: "Private link prepared. Share it only with the verified Owner.",
      });
    } catch {
      setNotice({
        error: true,
        text: "Could not prepare this private link. Verify the account and try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="text-lg font-semibold text-primary">
        Owner account access (optional for draft review)
      </h2>
      <p className="text-sm">{user ? "Active Owner account" : "Contact only · no login"}</p>
      {id !== user && (
        <details className="rounded-lg border p-3">
          <summary className="cursor-pointer font-medium text-primary">Edit contact</summary>
          <form
            className="mt-3 space-y-3"
            onSubmit={async (event) => {
              event.preventDefault();
              if (busy) return;
              const data = new FormData(event.currentTarget);
              setNotice(undefined);
              setBusy(true);
              try {
                const result = await supabase.rpc("admin_edit_owner_contact", {
                  contact: id,
                  owner_name: String(data.get("name") ?? ""),
                  owner_email: user ? (email ?? "") : String(data.get("email") ?? ""),
                  owner_phone: String(data.get("phone") ?? ""),
                });
                if (result.error) {
                  setNotice({
                    error: true,
                    text: "Could not save. Check the number, email and any conflicting Owner or account.",
                  });
                } else {
                  setLink("");
                  setVerified(false);
                  await reload();
                  setNotice({ error: false, text: "Owner contact updated." });
                }
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="block space-y-1 text-sm">
              <span>Owner name</span>
              <Input name="name" defaultValue={name} minLength={2} maxLength={100} required />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Email</span>
              <Input
                name="email"
                type="email"
                defaultValue={email ?? ""}
                readOnly={Boolean(user)}
                maxLength={254}
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Mobile number</span>
              <Input name="phone" type="tel" defaultValue={phone ?? ""} maxLength={32} />
            </label>
            <Button type="submit" size="sm" disabled={busy}>
              Save contact
            </Button>
          </form>
        </details>
      )}
      <p className="text-sm text-muted-foreground">
        Check the Owner’s identity and confirm which number and email they control before sharing a
        private account link. This one-time link sets or resets a password; the property-specific
        review link is prepared separately from the saved draft.
      </p>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-4 shrink-0"
          checked={verified}
          onChange={(event) => setVerified(event.target.checked)}
        />
        I have verified this contact.
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          disabled={!verified || busy || (!user && (!email || !phone))}
          onClick={() => void prepare()}
        >
          {user
            ? link
              ? "Replace password reset link"
              : "Prepare password reset link"
            : link
              ? "Replace setup link"
              : "Prepare one-time account setup link"}
        </Button>
        {!user && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={async () => {
              if (!window.confirm("Revoke this Owner’s pending setup links?")) return;
              setBusy(true);
              try {
                const result = await supabase.rpc("admin_revoke_owner_account_invite", {
                  contact: id,
                });
                if (result.error) throw result.error;
                setLink("");
                setNotice({ error: false, text: "Pending setup links revoked." });
              } catch {
                setNotice({ error: true, text: "Could not revoke the setup link." });
              } finally {
                setBusy(false);
              }
            }}
          >
            Revoke setup links
          </Button>
        )}
      </div>
      {notice && (
        <p role={notice.error ? "alert" : "status"} className="text-sm">
          {notice.text}
        </p>
      )}
      {link && (
        <div className="space-y-2">
          <label className="block space-y-1 text-sm">
            <span>{user ? "Private password reset link" : "Private account setup link"}</span>
            <Input value={link} readOnly onFocus={(event) => event.target.select()} />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link);
                  setNotice({ error: false, text: "Private link copied." });
                } catch {
                  setNotice({ error: true, text: "Select the private link above to copy it." });
                }
              }}
            >
              Copy private link
            </Button>
            <Button asChild size="sm" variant="outline">
              <a href={link} target="_blank" rel="noreferrer">
                Preview
              </a>
            </Button>
          </div>
          <AdminContactActions
            phone={phone}
            path="/list-property"
            message={`Hello, this is Nimra Properties. ${user ? "Use this private link to reset your Owner account password." : "Use this private link to set up your Owner account and access your existing listings."} ${link}`}
            showNumber={false}
          />
          <p className="text-xs text-muted-foreground">
            Review the draft and send it yourself from your signed-in Nimra WhatsApp Business
            account.
          </p>
        </div>
      )}
    </section>
  );
}
