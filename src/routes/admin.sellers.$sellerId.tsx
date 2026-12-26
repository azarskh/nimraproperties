import { PasswordInput } from "@/components/auth/PasswordInput";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Copy, KeyRound, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { AdminShell } from "@/components/admin/AdminShell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { setSellerTemporaryPassword } from "@/lib/seller.functions";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin/sellers/$sellerId")({
  head: () => ({ meta: [{ title: "Seller details | Nimra Properties" }] }),
  component: SellerDetail,
});

type Seller = {
  id: string;
  auth_user_id: string | null;
  email: string | null;
  full_name: string;
  phone: string | null;
  alternate_phone: string | null;
  address: string | null;
  must_change_password: boolean;
  created_at: string;
  listing_count: number;
};
type App = {
  id: string;
  seller_contact_id: string | null;
  title: string;
  locality: string | null;
  status: string;
  property_id: string | null;
};
type Property = {
  id: string;
  seller_contact_id: string | null;
  application_id: string | null;
  title: string;
  status: string;
  interest_count: number;
};
function tempPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  return Array.from(
    crypto.getRandomValues(new Uint8Array(20)),
    (byte) => alphabet[byte % alphabet.length],
  ).join("");
}

function SellerDetail() {
  const { sellerId } = Route.useParams();
  const [seller, setSeller] = useState<Seller | null>(null);
  const [apps, setApps] = useState<App[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [issuedPassword, setIssuedPassword] = useState("");

  const load = useCallback(async () => {
    const [s, a, p] = await Promise.all([
      supabase.rpc("admin_seller_contacts"),
      supabase
        .from("seller_applications")
        .select("id,seller_contact_id,title,locality,status,property_id")
        .eq("seller_contact_id", sellerId)
        .order("created_at", { ascending: false }),
      supabase
        .from("properties")
        .select("id,seller_contact_id,application_id,title,status,interest_count")
        .eq("seller_contact_id", sellerId),
    ]);
    if (s.error || a.error || p.error) toast.error("Could not load seller details.");
    setSeller((s.data ?? []).find((item) => item.id === sellerId) ?? null);
    setApps(a.data ?? []);
    setProperties(p.data ?? []);
    setLoading(false);
  }, [sellerId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function resetPassword() {
    if (!seller?.auth_user_id) return;
    const password = tempPassword();
    setBusy(true);
    try {
      await setSellerTemporaryPassword({ data: { userId: seller.auth_user_id, password } });
      setIssuedPassword(password);
      toast.success("Temporary password set. Share it with the seller privately.");
      await load();
    } catch {
      toast.error(
        "Could not set the password. Confirm the server-only Supabase admin key is configured for this deployment.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(issuedPassword);
      toast.success("Copied to clipboard.");
    } catch {
      toast.error("Clipboard access is unavailable. Select and copy the password manually.");
    }
  }

  if (loading)
    return (
      <AdminShell>
        <p className="text-sm text-muted-foreground">Loading seller…</p>
      </AdminShell>
    );
  if (!seller)
    return (
      <AdminShell>
        <Link
          to="/admin/sellers"
          className="inline-flex min-h-10 items-center text-sm text-primary"
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to sellers
        </Link>
        <p className="mt-6">Seller contact not found.</p>
      </AdminShell>
    );
  const submissions = apps.map((app) => ({
    title: app.title,
    locality: app.locality,
    status: properties.find((property) => property.application_id === app.id)?.status ?? app.status,
    interestCount: properties.find((property) => property.application_id === app.id)
      ?.interest_count,
    applicationId: app.id,
    propertyId: app.property_id,
  }));
  for (const property of properties.filter((item) => !item.application_id))
    submissions.push({
      title: property.title,
      locality: null,
      status: property.status,
      interestCount: property.interest_count,
      applicationId: "",
      propertyId: property.id,
    });

  return (
    <AdminShell>
      <Link
        to="/admin/sellers"
        className="inline-flex min-h-10 items-center text-sm font-medium text-primary hover:underline"
      >
        <ArrowLeft className="mr-2 h-4 w-4" />
        All sellers
      </Link>
      <header className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-gold">
            Seller contact
          </p>
          <h1 className="mt-1 text-3xl font-semibold text-primary">
            {seller.full_name || "Seller"}
          </h1>
          <p className="mt-2 break-all text-sm text-muted-foreground">
            {seller.email || "No email provided"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">
            {seller.auth_user_id ? "Seller account linked" : "Contact only · no login"}
          </Badge>
          <Badge variant="secondary">
            {seller.listing_count} {seller.listing_count === 1 ? "property" : "properties"}
          </Badge>
        </div>
      </header>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_340px]">
        <section className="space-y-6">
          <div className="rounded-xl border bg-card p-5">
            <h2 className="text-lg font-semibold text-primary">Profile details</h2>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              {[
                ["Email (unverified)", seller.email],
                ["Phone (unverified)", seller.phone || "Not provided"],
                ["Alternate phone", seller.alternate_phone || "Not provided"],
                ["Address", seller.address || "Not provided"],
                ["Contact added", new Date(seller.created_at).toLocaleDateString()],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-secondary/50 p-3">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-1 break-words text-sm">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="rounded-xl border bg-card p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-primary">Properties and submissions</h2>
              <Badge variant="secondary">{submissions.length}</Badge>
            </div>
            {submissions.length ? (
              <div className="mt-4 divide-y rounded-lg border">
                {submissions.map((item, index) => (
                  <div
                    key={`${item.title}-${index}`}
                    className="flex flex-col justify-between gap-2 p-4 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="font-medium">{item.title}</p>
                      {item.locality && (
                        <p className="mt-1 text-sm text-muted-foreground">{item.locality}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <Badge variant="secondary">{item.status.replaceAll("_", " ")}</Badge>
                      {item.interestCount != null && (
                        <span className="text-xs text-muted-foreground">
                          {item.interestCount} interests
                        </span>
                      )}
                      {item.propertyId && (
                        <Link
                          to="/admin/properties/$propertyId"
                          params={{ propertyId: item.propertyId }}
                          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                        >
                          Open property
                        </Link>
                      )}
                      {!item.propertyId && item.applicationId && (
                        <Link
                          to="/admin/applications/$applicationId"
                          params={{ applicationId: item.applicationId }}
                          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                        >
                          Open application
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-4 rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
                No property submissions.
              </p>
            )}
          </div>
        </section>
        {seller.auth_user_id ? (
          <aside className="h-fit rounded-xl border bg-card p-5">
            <h2 className="text-lg font-semibold text-primary">Account recovery</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Only use this after the seller requests sign-in help. The current password will be
              replaced.
            </p>
            <Button
              className="mt-4 w-full"
              variant="outline"
              disabled={busy}
              onClick={() => setConfirmReset(true)}
            >
              {busy ? (
                <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <KeyRound className="mr-2 h-4 w-4" />
              )}
              Generate temporary password
            </Button>
            {issuedPassword && (
              <div className="mt-4 rounded-lg bg-secondary p-3">
                <p className="text-xs font-medium">Share privately with seller</p>
                <div className="mt-2 flex items-center gap-2">
                  <PasswordInput
                    label="temporary password"
                    aria-label="Temporary password"
                    autoComplete="off"
                    readOnly
                    value={issuedPassword}
                  />
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Copy temporary password"
                    onClick={() => void copyPassword()}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
            {seller.must_change_password && (
              <p className="mt-3 text-xs font-medium text-gold">
                Password change required at next sign in.
              </p>
            )}
          </aside>
        ) : (
          <aside className="h-fit rounded-xl border bg-secondary/40 p-5">
            <h2 className="text-lg font-semibold text-primary">Seller portal access</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              This contact record has no login or password. It keeps the owner’s details and
              listings together for the Nimra team.
            </p>
          </aside>
        )}
      </div>
      {seller.auth_user_id && (
        <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Generate a temporary password?</AlertDialogTitle>
              <AlertDialogDescription>
                This immediately replaces the current password for {seller.email || "this account"}.
                Only continue if the seller requested help; share the new password privately.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  setConfirmReset(false);
                  void resetPassword();
                }}
              >
                Generate password
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </AdminShell>
  );
}
