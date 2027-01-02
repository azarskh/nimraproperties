import { useEffect, useState } from "react";
import { z } from "zod";
import { AdminContactActions } from "@/components/admin/AdminContactActions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { collectionReceipt } from "@/lib/concierge";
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
  alternate,
  address,
  active,
  drafts = [],
  reload,
}: {
  id: string;
  user: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  alternate: string | null;
  address: string | null;
  active: boolean;
  drafts?: { id: string; title: string }[];
  reload: () => Promise<void>;
}) {
  const [draftId, setDraftId] = useState("");
  const [reviewLink, setReviewLink] = useState("");
  const [verified, setVerified] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();
  const [deleteBlocker, setDeleteBlocker] = useState<string | null>(
    "Checking whether this Owner can be removed...",
  );
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState("");
  useEffect(() => {
    let mounted = true;
    void supabase.rpc("admin_owner_delete_blocker", { target: id }).then(({ data, error }) => {
      if (mounted)
        setDeleteBlocker(error ? "Could not verify removal eligibility. Please refresh." : data);
    });
    return () => {
      mounted = false;
    };
  }, [id, active]);
  function resetLink() {
    setLink("");
    setReviewLink("");
    setVerified(false);
  }
  async function prepare() {
    if (!active || !verified || busy) return;
    if (
      link &&
      !window.confirm(
        "Prepare a replacement account link? Share it only with the intended verified Owner.",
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
          headers: { Authorization: "Bearer " + session.data.session.access_token },
        });
        setLink(productionOrigin + "/owner-account/recover#" + result.token);
      } else {
        const result = await supabase.rpc("admin_prepare_owner_account_invite", {
          contact: id,
          verified: true,
        });
        const parsed = inviteResponse.safeParse(result.data);
        if (result.error || !parsed.success)
          throw Error(
            "Could not prepare setup. Check for a unique Owner contact with verified email and mobile.",
          );
        setLink(productionOrigin + "/owner-account/" + parsed.data.id + "#" + parsed.data.token);
      }
      setNotice({
        error: false,
        text: "Private account link prepared. Share only with the verified Owner.",
      });
    } catch {
      setNotice({
        error: true,
        text: "Could not prepare the private account link. Verify the account and try again.",
      });
    } finally {
      setBusy(false);
    }
  }
  async function loadReviewLink() {
    if (!draftId || !verified || busy) return;
    setBusy(true);
    setReviewLink("");
    setNotice(undefined);
    try {
      const status = await supabase.rpc("admin_concierge_listing_status", { property: draftId });
      const review = z
        .object({
          id: z.string().uuid(),
          recoverable: z.literal(true),
          stale: z.literal(false),
          revoked: z.literal(false),
          recipient_changed: z.literal(false),
          expires_at: z.string(),
        })
        .safeParse(status.data);
      if (status.error || !review.success || Date.parse(review.data.expires_at) <= Date.now())
        throw Error();
      const result = await supabase.rpc("admin_get_concierge_listing_review_link", {
        property: draftId,
        expected_review: review.data.id,
        prepare_legacy: false,
      });
      const parsed = collectionReceipt.safeParse(result.data);
      if (result.error || !parsed.success || parsed.data.id !== review.data.id) throw Error();
      setReviewLink(`${productionOrigin}/listing-review/${parsed.data.id}#${parsed.data.token}`);
      setNotice({
        error: false,
        text: "Existing review link added. Its previous links remain valid.",
      });
    } catch {
      setNotice({
        error: true,
        text: "No current copyable link for that draft. Open its property record to review the link status.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function changeActive() {
    if (busy) return;
    if (
      !window.confirm(
        active
          ? "Deactivate this Owner? Sign-in and private links will stop working. Listings and history will be retained."
          : "Reactivate this Owner? The Owner can sign in again. Previously revoked links stay revoked; create new links if needed.",
      )
    )
      return;
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await supabase.rpc("admin_set_owner_active", { target: id, active: !active });
      if (result.error) throw result.error;
      resetLink();
      await reload();
      setNotice({
        error: false,
        text: active ? "Owner deactivated. Listings and history retained." : "Owner reactivated.",
      });
    } catch {
      setNotice({
        error: true,
        text: "Could not change this Owner's status. Refresh and try again.",
      });
    } finally {
      setBusy(false);
    }
  }
  async function permanentlyDelete() {
    if (busy || deleteBlocker !== null || confirmDelete !== "DELETE") return;
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await supabase.rpc("admin_delete_owner_record", {
        target: id,
        confirmation: confirmDelete,
      });
      if (result.error) throw result.error;
      setDeleteOpen(false);
      resetLink();
      await reload();
    } catch {
      setNotice({
        error: true,
        text: "Could not remove this Owner. A linked listing, account or history may now exist. Refresh and try again.",
      });
      setDeleteOpen(false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <div>
        <h2 className="text-lg font-semibold text-primary">Owner account management</h2>
        <p className="mt-1 text-sm font-medium" role="status">
          {!active
            ? "Deactivated Owner"
            : user
              ? "Active Owner account"
              : "Active contact only — no login"}
        </p>
      </div>
      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer font-medium text-primary">Edit Owner details</summary>
        <form
          key={[id, name, email, phone, alternate, address].join("|")}
          className="mt-3 space-y-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            const data = new FormData(event.currentTarget);
            setNotice(undefined);
            setBusy(true);
            const field = (key: string) => String(data.get(key) ?? "");
            try {
              const result = await supabase.rpc("admin_update_owner_record", {
                target: id,
                owner_name: field("name"),
                owner_email: field("email"),
                owner_phone: field("phone"),
                owner_alternate_phone: field("alternate"),
                owner_address: field("address"),
              });
              if (result.error) throw result.error;
              resetLink();
              await reload();
              setNotice({
                error: false,
                text: "Owner details saved. If the email or mobile changed, any old private recipient links were revoked.",
              });
            } catch {
              setNotice({
                error: true,
                text: "Could not save Owner details. Check the contact information and possible duplicates.",
              });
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
            <span>Email{user ? " (sign-in)" : ""}</span>
            <Input
              name="email"
              type="email"
              defaultValue={email ?? ""}
              readOnly={Boolean(user)}
              maxLength={254}
            />
          </label>
          {user && (
            <p className="text-xs text-muted-foreground">
              The verified sign-in email cannot be changed here.
            </p>
          )}
          <label className="block space-y-1 text-sm">
            <span>Mobile number</span>
            <Input name="phone" type="tel" defaultValue={phone ?? ""} maxLength={32} />
          </label>
          <label className="block space-y-1 text-sm">
            <span>Alternate phone</span>
            <Input name="alternate" type="tel" defaultValue={alternate ?? ""} maxLength={32} />
          </label>
          <label className="block space-y-1 text-sm">
            <span>Address</span>
            <Input name="address" defaultValue={address ?? ""} maxLength={500} />
          </label>
          <p className="text-xs text-muted-foreground">
            Changing the recipient email or mobile revokes previously shared private links. Share a
            new link with the verified recipient when needed.
          </p>
          <Button type="submit" size="sm" disabled={busy}>
            Save Owner details
          </Button>
        </form>
      </details>
      <div className="space-y-2 rounded-lg border p-3">
        <h3 className="text-sm font-semibold">Account access</h3>
        <p className="text-xs text-muted-foreground">
          {active
            ? "Deactivate to stop Owner sign-in and private links without removing their listings, requests or history."
            : "This Owner cannot sign in or use old private links. Reactivate when access should resume."}
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void changeActive()}
        >
          {active ? "Deactivate Owner" : "Reactivate Owner"}
        </Button>
      </div>
      {active && (
        <>
          <p className="text-sm text-muted-foreground">
            Verify the Owner's identity before preparing a private account link. Review links are
            managed separately on the listing.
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
                  if (!window.confirm("Revoke this Owner's pending setup links?")) return;
                  setBusy(true);
                  try {
                    const result = await supabase.rpc("admin_revoke_owner_account_invite", {
                      contact: id,
                    });
                    if (result.error) throw result.error;
                    resetLink();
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
          {drafts.length > 0 && (user || link) && (
            <div className="space-y-2 rounded-lg border p-3">
              <h3 className="text-sm font-semibold">Prepare account and property review message</h3>
              <label className="block space-y-1 text-sm">
                <span>Draft with a current private review link</span>
                <select
                  className="block w-full rounded-md border bg-background px-3"
                  value={draftId}
                  onChange={(event) => {
                    setDraftId(event.target.value);
                    setReviewLink("");
                  }}
                >
                  <option value="">Choose a draft</option>
                  {drafts.map((draft) => (
                    <option key={draft.id} value={draft.id}>
                      {draft.title}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!draftId || !verified || busy}
                onClick={() => void loadReviewLink()}
              >
                Add existing review link
              </Button>
              {reviewLink && verified && (
                <AdminContactActions
                  phone={phone}
                  path="/list-property"
                  showNumber={false}
                  message={[
                    "Hello, this is Nimra Properties.",
                    user
                      ? `1. Sign in to manage your properties, activity, enquiries, visits and services: ${productionOrigin}/owner/login`
                      : `1. Recommended: Set your password once to manage your properties, activity, enquiries, visits and services: ${link}`,
                    `2. Review your property details and photos, make corrections and submit for Nimra’s approval. You can review without signing in: ${reviewLink}`,
                  ].join("\n\n")}
                />
              )}
            </div>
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
                message={
                  "Hello, this is Nimra Properties. " +
                  (user
                    ? "Use this private link to reset your Owner account password."
                    : "Use this private link to set up your Owner account.") +
                  " " +
                  link
                }
                showNumber={false}
              />
            </div>
          )}
        </>
      )}
      <div className="space-y-2 border-t pt-3">
        <h3 className="text-sm font-semibold">Permanent removal</h3>
        <p className="text-xs text-muted-foreground">
          {deleteBlocker ??
            "Only this empty, unlinked Owner record can be deleted. This cannot be undone."}
        </p>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={busy || deleteBlocker !== null}
          onClick={() => {
            setConfirmDelete("");
            setDeleteOpen(true);
          }}
        >
          Delete Owner
        </Button>
      </div>
      {notice && (
        <p role={notice.error ? "alert" : "status"} className="text-sm">
          {notice.text}
        </p>
      )}
      <Dialog
        open={deleteOpen}
        onOpenChange={(value) => {
          if (!busy) setDeleteOpen(value);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this Owner permanently?</DialogTitle>
            <DialogDescription>
              This deletes only the verified empty Owner record. Linked listings, requests or
              history block permanent removal. Type DELETE to confirm.
            </DialogDescription>
          </DialogHeader>
          <label className="space-y-1 text-sm">
            <span>Type DELETE</span>
            <Input
              value={confirmDelete}
              onChange={(event) => setConfirmDelete(event.target.value)}
              autoComplete="off"
            />
          </label>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy || confirmDelete !== "DELETE"}
              onClick={() => void permanentlyDelete()}
            >
              Permanently delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
