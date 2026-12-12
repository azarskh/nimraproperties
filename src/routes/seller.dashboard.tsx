import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Building2, Eye, LogOut, Plus, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export const Route = createFileRoute("/seller/dashboard")({
  head: () => ({ meta: [{ title: "Seller dashboard | Nimra Properties" }] }),
  component: SellerDashboard,
});

type Application = Tables<"seller_applications">;
type Property = Pick<
  Tables<"properties">,
  "id" | "title" | "slug" | "status" | "interest_count" | "application_id" | "photos"
>;

function statusLabel(app: Application, property?: Property) {
  if (app.status === "rejected") return "Not approved";
  if (app.status === "changes_requested") return "Changes requested";
  if (property?.status === "published") return "Published";
  if (property) return "Approved · awaiting publication";
  const labels: Record<string, string> = {
    pending_review: "Under review",
    under_verification: "Being verified",
    awaiting_payment: "Awaiting payment",
    ready_to_publish: "Approved · preparing listing",
    converted: "Approved",
  };
  return labels[app.status] ?? app.status.replaceAll("_", " ");
}

function SellerDashboard() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<Tables<"seller_profiles"> | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [saving, setSaving] = useState(false);
  const [password1, setPassword1] = useState("");
  const [password2, setPassword2] = useState("");

  const load = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      await navigate({ to: "/seller/login" });
      return;
    }
    const [
      { data: p, error: profileError },
      { data: apps, error: appError },
      { data: ownedProperties, error: propertyError },
    ] = await Promise.all([
      supabase.from("seller_profiles").select("*").eq("user_id", user.id).maybeSingle(),
      supabase
        .from("seller_applications")
        .select("*")
        .eq("owner_user_id", user.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("properties")
        .select("id,title,slug,status,interest_count,application_id,photos")
        .eq("seller_user_id", user.id)
        .order("created_at", { ascending: false }),
    ]);
    if (profileError || appError || propertyError)
      toast.error("Could not load your seller account. Please try again.");
    setProfile(p);
    setApplications(apps ?? []);
    setProperties(ownedProperties ?? []);
    setLoading(false);
  }, [navigate]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeCount = useMemo(() => {
    const inReview = applications.filter((a) =>
      [
        "pending_review",
        "under_verification",
        "changes_requested",
        "awaiting_payment",
        "ready_to_publish",
      ].includes(a.status),
    ).length;
    const activeManaged = properties.filter(
      (p) => p.status === "draft" || p.status === "published",
    ).length;
    return inReview + activeManaged;
  }, [applications, properties]);
  const propertyByApplication = useMemo(
    () => new Map(properties.filter((p) => p.application_id).map((p) => [p.application_id!, p])),
    [properties],
  );

  async function updateProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setSaving(true);
    const { error } = await supabase
      .from("seller_profiles")
      .update({
        full_name: String(data.get("full_name") ?? "").trim(),
        phone: String(data.get("phone") ?? "").trim(),
        alternate_phone: String(data.get("alternate_phone") ?? "").trim() || null,
        address: String(data.get("address") ?? "").trim() || null,
      })
      .eq("user_id", profile?.user_id ?? "");
    setSaving(false);
    if (error) {
      toast.error("Could not save profile.");
      return;
    }
    toast.success("Profile updated.");
    await load();
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (password1.length < 12) {
      toast.error("Use at least 12 characters for this new password.");
      return;
    }
    if (password1 !== password2) {
      toast.error("The passwords do not match.");
      return;
    }
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password: password1 });
    if (!error) {
      const { error: flagError } = await supabase.rpc("complete_seller_password_change");
      if (flagError)
        toast.error(
          "Password changed, but we could not update the account status. Please contact the administrator.",
        );
      else toast.success("Your password has been changed.");
    } else toast.error(error.message);
    setSaving(false);
    setPassword1("");
    setPassword2("");
    await load();
  }

  async function signOut() {
    await supabase.auth.signOut();
    await navigate({ to: "/seller/login" });
  }

  if (loading)
    return (
      <main className="grid min-h-screen place-items-center text-sm text-muted-foreground">
        Loading your account…
      </main>
    );
  if (!profile)
    return (
      <main className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="text-2xl font-semibold text-primary">Seller account setup is incomplete</h1>
        <p className="mt-3 text-muted-foreground">
          Your account profile could not be found. Please contact Nimra Properties before submitting
          again.
        </p>
        <Link className="mt-5 inline-block text-primary underline" to="/list-property">
          Return to your listing
        </Link>
      </main>
    );
  if (profile.must_change_password)
    return (
      <main className="grid min-h-screen place-items-center bg-background px-4 py-10">
        <section className="w-full max-w-lg rounded-2xl border bg-card p-6 shadow-card sm:p-8">
          <ShieldCheck className="h-7 w-7 text-primary" />
          <h1 className="mt-4 text-2xl font-semibold text-primary">
            Change your temporary password
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Set a private password before opening your seller dashboard.
          </p>
          <form onSubmit={changePassword} className="mt-5 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="new-password">New password</Label>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                minLength={12}
                required
                value={password1}
                onChange={(e) => setPassword1(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm-password">Confirm password</Label>
              <Input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                minLength={12}
                required
                value={password2}
                onChange={(e) => setPassword2(e.target.value)}
              />
            </div>
            <Button disabled={saving} className="w-full">
              {saving ? "Saving…" : "Change password"}
            </Button>
          </form>
          <button
            type="button"
            className="mt-4 w-full text-sm text-muted-foreground underline underline-offset-4"
            onClick={signOut}
          >
            Sign out
          </button>
        </section>
      </main>
    );

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
          <div>
            <Link to="/" className="text-sm font-semibold text-primary">
              Nimra Properties
            </Link>
            <p className="text-xs text-muted-foreground">Seller account</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-sm sm:inline">{profile.email}</span>
            <Button variant="outline" size="sm" onClick={signOut}>
              <LogOut className="mr-2 h-4 w-4" />
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 py-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-gold">
              Seller dashboard
            </p>
            <h1 className="mt-1 text-3xl font-semibold text-primary">
              Welcome, {profile.full_name || "Seller"}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Track property reviews and manage your account.
            </p>
          </div>
          <Button asChild disabled={activeCount >= 2}>
            <Link to="/list-property">
              <Plus className="mr-2 h-4 w-4" />
              Add property <span className="ml-1 text-xs">({activeCount}/2)</span>
            </Link>
          </Button>
        </div>
        {activeCount >= 2 && (
          <p className="mt-4 rounded-lg border border-gold/30 bg-gold-soft/40 p-3 text-sm">
            You have reached the limit of two active properties. Rejected or withdrawn properties do
            not count.
          </p>
        )}
        <section className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border bg-card p-5">
            <p className="text-sm text-muted-foreground">Active properties</p>
            <p className="mt-2 text-3xl font-semibold text-primary">
              {activeCount} <span className="text-base font-normal text-muted-foreground">/ 2</span>
            </p>
          </div>
          <div className="rounded-xl border bg-card p-5">
            <p className="text-sm text-muted-foreground">Awaiting review</p>
            <p className="mt-2 text-3xl font-semibold text-primary">
              {
                applications.filter((a) =>
                  ["pending_review", "under_verification", "ready_to_publish"].includes(a.status),
                ).length
              }
            </p>
          </div>
          <div className="rounded-xl border bg-card p-5">
            <p className="text-sm text-muted-foreground">Buyer interest</p>
            <p className="mt-2 text-3xl font-semibold text-primary">
              {properties.reduce(
                (sum, p) => sum + (p.status === "published" ? p.interest_count : 0),
                0,
              )}
            </p>
          </div>
        </section>
        <section className="mt-8">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold text-primary">Your properties</h2>
              <p className="text-sm text-muted-foreground">
                Only you and the Nimra review team can see unapproved listings.
              </p>
            </div>
          </div>
          {!applications.length && !properties.length ? (
            <div className="rounded-xl border border-dashed bg-card p-10 text-center">
              <Building2 className="mx-auto h-9 w-9 text-muted-foreground" />
              <h3 className="mt-3 font-semibold text-primary">No properties yet</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Start by submitting a property for review.
              </p>
              <Button asChild className="mt-4">
                <Link to="/list-property">
                  <Plus className="mr-2 h-4 w-4" />
                  List a property
                </Link>
              </Button>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {applications.map((app) => {
                const property = propertyByApplication.get(app.id);
                return (
                  <article key={app.id} className="rounded-xl border bg-card p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-muted-foreground">
                          {app.ref_code ?? "Property submission"}
                        </p>
                        <h3 className="mt-1 font-semibold text-primary">{app.title}</h3>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {app.locality}, {app.city}
                        </p>
                      </div>
                      <Badge
                        variant={
                          property?.status === "published"
                            ? "default"
                            : app.status === "rejected"
                              ? "destructive"
                              : "secondary"
                        }
                      >
                        {statusLabel(app, property)}
                      </Badge>
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t pt-3 text-sm">
                      <span className="text-muted-foreground">
                        {property?.status === "published" ? (
                          <>
                            <Eye className="mr-1 inline h-4 w-4" />
                            {property.interest_count} interested
                          </>
                        ) : (
                          "Review updates appear here"
                        )}
                      </span>
                      {property?.status === "published" && (
                        <Link
                          className="flex items-center gap-1 font-medium text-primary"
                          to="/properties/$slug"
                          params={{ slug: property.slug }}
                        >
                          View listing <ArrowRight className="h-4 w-4" />
                        </Link>
                      )}
                    </div>
                    {app.admin_notes && (
                      <p className="mt-3 rounded-md bg-secondary p-3 text-sm">
                        <strong>Team note:</strong> {app.admin_notes}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
        <section className="mt-8 rounded-xl border bg-card p-5 md:p-7">
          <div>
            <h2 className="text-xl font-semibold text-primary">Your profile</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Keep your contact details up to date for property reviews.
            </p>
          </div>
          <form onSubmit={updateProfile} className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="profile-name">Name</Label>
              <Input id="profile-name" name="full_name" required defaultValue={profile.full_name} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="profile-phone">Phone</Label>
              <Input id="profile-phone" name="phone" required defaultValue={profile.phone} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="profile-alt-phone">Alternate phone</Label>
              <Input
                id="profile-alt-phone"
                name="alternate_phone"
                defaultValue={profile.alternate_phone ?? ""}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="profile-address">Address</Label>
              <Textarea
                id="profile-address"
                name="address"
                defaultValue={profile.address ?? ""}
                rows={2}
              />
            </div>
            <Button type="submit" disabled={saving} className="sm:col-span-2">
              {saving ? "Saving…" : "Save profile"}
            </Button>
          </form>
        </section>
      </div>
    </main>
  );
}

