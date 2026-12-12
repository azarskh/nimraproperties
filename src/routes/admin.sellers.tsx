import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Copy, KeyRound, LoaderCircle, Users } from "lucide-react";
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

export const Route = createFileRoute("/admin/sellers")({
  head: () => ({ meta: [{ title: "Seller accounts | Nimra Properties" }] }),
  component: Sellers,
});

type Seller = {
  user_id: string;
  email: string;
  full_name: string;
  phone: string;
  alternate_phone: string | null;
  address: string | null;
  must_change_password: boolean;
  created_at: string;
  listing_count: number;
};

function tempPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

function Sellers() {
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [apps, setApps] = useState<
    {
      id: string;
      owner_user_id: string | null;
      title: string;
      locality: string | null;
      status: string;
      property_id: string | null;
    }[]
  >([]);
  const [properties, setProperties] = useState<
    {
      id: string;
      seller_user_id: string | null;
      application_id: string | null;
      title: string;
      status: string;
      interest_count: number;
    }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [issued, setIssued] = useState<Record<string, string>>({});
  const [resetTarget, setResetTarget] = useState<Seller | null>(null);

  async function load() {
    const [s, a, p] = await Promise.all([
      supabase.rpc("admin_sellers"),
      supabase
        .from("seller_applications")
        .select("id,owner_user_id,title,locality,status,property_id")
        .order("created_at", { ascending: false }),
      supabase
        .from("properties")
        .select("id,seller_user_id,application_id,title,status,interest_count"),
    ]);
    if (s.error || a.error || p.error)
      toast.error("Could not load seller records. Check admin access and the database migration.");
    setSellers(s.data ?? []);
    setApps(a.data ?? []);
    setProperties(p.data ?? []);
    setLoading(false);
  }
  useEffect(() => {
    void load();
  }, []);

  async function resetPassword(seller: Seller) {
    const value = tempPassword();
    setBusy(seller.user_id);
    try {
      await setSellerTemporaryPassword({ data: { userId: seller.user_id, password: value } });
      setIssued({ ...issued, [seller.user_id]: value });
      toast.success("Temporary password set. Share it with the seller privately.");
      await load();
    } catch {
      toast.error(
        "Could not set the password. Confirm SUPABASE_SERVICE_ROLE_KEY is configured on the server.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Copied to clipboard.");
    } catch {
      toast.error("Clipboard access is unavailable. Select and copy the password manually.");
    }
  }

  return (
    <AdminShell>
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-gold">Accounts</p>
        <h1 className="mt-1 text-3xl font-semibold text-primary">Sellers</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Seller account records and linked property submissions. Passwords are never visible here.
        </p>
      </div>
      {loading ? (
        <p className="mt-8 text-sm text-muted-foreground">Loading sellers…</p>
      ) : sellers.length === 0 ? (
        <div className="mt-7 rounded-xl border border-dashed bg-card p-10 text-center">
          <Users className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">No seller accounts yet.</p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {sellers.map((seller) => {
            const sellerApps = apps.filter((app) => app.owner_user_id === seller.user_id);
            const sellerProps = properties.filter(
              (property) => property.seller_user_id === seller.user_id,
            );
            return (
              <details key={seller.user_id} className="group rounded-xl border bg-card">
                <summary className="flex cursor-pointer list-none flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <p className="font-semibold text-primary">{seller.full_name || "Seller"}</p>
                    <p className="mt-1 break-all text-sm text-muted-foreground">
                      {seller.email} · {seller.phone || "No phone"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary">
                      {seller.listing_count}{" "}
                      {seller.listing_count === 1 ? "property" : "properties"}
                    </Badge>
                    <span className="text-sm text-primary underline underline-offset-4">
                      Open seller
                    </span>
                  </div>
                </summary>
                <div className="border-t px-5 py-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <h2 className="text-sm font-semibold text-primary">Seller profile</h2>
                      <p className="mt-2 text-sm">{seller.email}</p>
                      <p className="mt-1 text-sm">
                        {seller.phone || "Phone not provided"}
                        {seller.alternate_phone ? ` · Alternate: ${seller.alternate_phone}` : ""}
                      </p>
                      {seller.address && (
                        <p className="mt-1 text-sm text-muted-foreground">{seller.address}</p>
                      )}
                      <p className="mt-2 text-xs text-muted-foreground">
                        Account created {new Date(seller.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <details className="group/recovery h-fit rounded-lg border bg-background">
                      <summary className="flex cursor-pointer list-none items-center gap-3 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary text-primary">
                          <KeyRound className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-primary">
                            Account recovery
                          </span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            Reveal password reset options
                          </span>
                        </span>
                        <span
                          aria-hidden="true"
                          className="text-muted-foreground transition-transform group-open/recovery:rotate-180"
                        >
                          ▾
                        </span>
                      </summary>
                      <div className="space-y-3 border-t p-4">
                        <p className="text-sm text-muted-foreground">
                          Create a temporary password only if this seller asks for help signing in.
                          They will be asked to change it after their next sign in.
                        </p>
                        <Button
                          size="sm"
                          className="w-full sm:w-auto"
                          disabled={busy === seller.user_id}
                          onClick={() => setResetTarget(seller)}
                        >
                          {busy === seller.user_id ? (
                            <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
                          ) : (
                            <KeyRound className="mr-2 h-4 w-4" />
                          )}
                          Generate temporary password
                        </Button>
                        {issued[seller.user_id] && (
                          <div className="rounded-md bg-secondary p-3">
                            <p className="text-xs font-medium">Share privately with seller</p>
                            <div className="mt-1 flex items-center gap-2">
                              <code className="min-w-0 flex-1 break-all text-xs">
                                {issued[seller.user_id]}
                              </code>
                              <Button
                                variant="outline"
                                size="icon"
                                aria-label="Copy temporary password"
                                onClick={() => void copy(issued[seller.user_id]!)}
                              >
                                <Copy className="h-4 w-4" />
                              </Button>
                            </div>
                          </div>
                        )}
                        {seller.must_change_password && (
                          <p className="text-xs font-medium text-gold">
                            Password change required at next sign in.
                          </p>
                        )}
                      </div>
                    </details>
                  </div>
                  <div className="mt-5">
                    <h2 className="text-sm font-semibold text-primary">
                      Seller properties and submissions
                    </h2>
                    {sellerApps.length || sellerProps.length ? (
                      <div className="mt-2 divide-y rounded-lg border">
                        {sellerApps.map((app) => {
                          const prop = sellerProps.find((p) => p.application_id === app.id);
                          return (
                            <div
                              key={app.id}
                              className="flex flex-col justify-between gap-1 p-3 sm:flex-row sm:items-center"
                            >
                              <span className="text-sm font-medium">
                                {app.title}
                                <span className="ml-2 text-xs font-normal text-muted-foreground">
                                  {app.locality}
                                </span>
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {prop
                                  ? `Property ${prop.status} · ${prop.interest_count} interests`
                                  : app.status.replaceAll("_", " ")}
                              </span>
                            </div>
                          );
                        })}
                        {sellerProps
                          .filter((p) => !p.application_id)
                          .map((prop) => (
                            <div key={prop.id} className="flex justify-between gap-2 p-3">
                              <span className="text-sm font-medium">{prop.title}</span>
                              <span className="text-xs text-muted-foreground">
                                {prop.status} · {prop.interest_count} interests
                              </span>
                            </div>
                          ))}
                      </div>
                    ) : (
                      <p className="mt-2 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                        No property submissions.
                      </p>
                    )}
                  </div>
                </div>
              </details>
            );
          })}
        </div>
      )}
      <AlertDialog
        open={!!resetTarget}
        onOpenChange={(open) => {
          if (!open) setResetTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Generate a temporary password?</AlertDialogTitle>
            <AlertDialogDescription>
              This immediately replaces the current password for {resetTarget?.email}. Only do this
              after the seller has requested account help. You will need to share the new password
              with them privately.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (resetTarget) void resetPassword(resetTarget);
                setResetTarget(null);
              }}
            >
              Generate password
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminShell>
  );
}

