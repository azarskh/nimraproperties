import { CustomerPortalSwitch } from "@/components/auth/CustomerPortalSwitch";
import { customerRoleFor, rememberCustomerPortal, calendarItemsForPortal } from "@/lib/customer-access";
import { OwnerAgenda } from "@/components/seller/OwnerAgenda";
import {
  ownerCurrentReview,
  ownerPortfolioActivity,
  type OwnerPortfolioActivity,
} from "@/lib/owner-portfolio";
import { PwaCustomerMenuItems } from "@/components/public/PwaInstallProvider";
import { OwnerNavigation } from "@/components/seller/OwnerNavigation";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { CustomerNotifications } from "@/components/CustomerNotifications";
import { authMessage } from "@/lib/seller-auth";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Building2,
  Eye,
  LogOut,
  Pencil,
  Plus,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SellerPropertyForm, type ApplicationInput } from "@/components/seller/SellerPropertyForm";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export const Route = createFileRoute("/seller/dashboard")({
  validateSearch: (
    search,
  ): { edit?: string | undefined; editApp?: string | undefined; add?: boolean } => ({
    edit: typeof search["edit"] === "string" ? search["edit"] : undefined,
    editApp: typeof search["editApp"] === "string" ? search["editApp"] : undefined,
    add: search["add"] === true || search["add"] === "true" || search["add"] === "1",
  }),
  head: () => ({ meta: [{ title: "Owner dashboard | Nimra Properties" }] }),
  component: SellerDashboard,
});

type Application = ApplicationInput;
type Property = Pick<
  Tables<"properties">,
  | "ref_code"
  | "amenities"
  | "photo_metadata"
  | "builtup_area"
  | "facing"
  | "furnishing"
  | "floor_number"
  | "total_floors"
  | "property_age"
  | "possession_status"
  | "listing_terms"
  | "private_pricing"
  | "visit_availability"
  | "maintenance"
  | "price_negotiable"
  | "deposit"
  | "updated_at"
  | "id"
  | "title"
  | "slug"
  | "status"
  | "interest_count"
  | "application_id"
  | "photos"
  | "category"
  | "purpose"
  | "property_type"
  | "locality"
  | "city"
  | "price"
  | "description"
  | "bhk"
  | "carpet_area"
  | "address"
> & {
  revision?: {
    version: string;
    status: string;
    remarks: string;
    proposal: Property | null;
    stale: boolean;
  };
};
function statusLabel(app: Application, property?: Property) {
  if (app.status === "rejected") return "Not approved";
  if (app.status === "changes_requested") return "Changes requested";
  if (property)
    return (
      (
        {
          published: "Published",
          archived: "Archived",
          sold: "Sold",
          rented: "Rented",
          draft: "Approved – not live",
        } as Record<string, string>
      )[property.status] ?? property.status
    );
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
  const { edit, editApp, add } = Route.useSearch();
  const handledEdit = useRef<string | null>(null);
  const navigate = useNavigate();
  const [activity, setActivity] = useState<OwnerPortfolioActivity>();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<Tables<"seller_profiles"> | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [appointments, setAppointments] = useState<
    { id: string; kind: string; status: string; start: string | null }[]
  >([]);
  const [saving, setSaving] = useState(false);
  const [locked, setLocked] = useState(false);
  const [password1, setPassword1] = useState("");
  const [password2, setPassword2] = useState("");
  const [showAddProperty, setShowAddProperty] = useState(false);
  const [editingLive, editLive] = useState<Property | null>(null);
  const [editingApplication, setEditingApplication] = useState<Application | null>(null);

  const load = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      toast.error("Please sign in to access your Owner account.");
      await navigate({ to: "/seller/login" });
      return;
    }
    const kind = await customerRoleFor("seller");
    if (kind.error) {
      toast.error("Could not check your account. Please sign in again.");
      await navigate({ to: "/seller/login" });
      return;
    }
    if (kind.data === "locked") {
      setLocked(true);
      setLoading(false);
      return;
    }
    setLocked(false);
    if (kind.data !== "seller") {
      await navigate({ to: kind.data === "admin" ? "/admin/dashboard" : "/seller/login" });
      return;
    }
    rememberCustomerPortal(user.id,"seller");
    const [
      { data: p, error: profileError },
      { data: apps, error: appError },
      { data: ownedProperties, error: propertyError },
      { data: appointmentRows },
      { data: activityRows },
    ] = await Promise.all([
      supabase.from("seller_profiles").select("*").eq("user_id", user.id).maybeSingle(),
      supabase
        .from("seller_applications")
        .select("*")
        .eq("owner_user_id", user.id)
        .order("created_at", { ascending: false }),
      supabase.rpc("my_listings"),
      calendarItemsForPortal("seller"),
      supabase.rpc("owner_portfolio_activity"),
    ]);
    if (profileError || appError || propertyError)
      toast.error("Could not load your Owner account. Please try again.");
    setActivity(ownerPortfolioActivity.safeParse(activityRows).data);
    setProfile(p);
    setApplications(apps ?? []);
    setProperties((ownedProperties ?? []) as unknown as Property[]);
    setAppointments(
      (appointmentRows ?? []) as unknown as {
        id: string;
        kind: string;
        status: string;
        start: string | null;
      }[],
    );
    setLoading(false);
  }, [navigate]);

  const listingInput = useCallback(
    (p: Property, proposal = false): Application => {
      const row = (proposal && !p.revision?.stale && p.revision?.proposal) || p;
      return {
        id: p.application_id ?? p.id,
        ref_code: p.ref_code,
        city: p.city,
        status: p.status,
        title: row.title,
        category: row.category,
        purpose: row.purpose,
        property_type: row.property_type,
        locality: row.locality,
        expected_price: row.price,
        photo_paths: row.photos,
        owner_name: profile?.full_name ?? "",
        owner_phone: profile?.phone ?? "",
        admin_notes: p.revision?.remarks || null,
        details: {
          description: row.description,
          address: row.address,
          bhk: row.bhk,
          carpet_area: row.carpet_area,
          builtup_area: row.builtup_area,
          facing: row.facing,
          furnishing: row.furnishing,
          floor_number: row.floor_number,
          total_floors: row.total_floors,
          property_age: row.property_age,
          possession_status: row.possession_status,
          amenities: row.amenities,
          photo_metadata: row.photo_metadata,
          listing_terms: row.listing_terms,
          private_pricing: row.private_pricing,
          visit_availability: row.visit_availability,
          maintenance: row.maintenance,
          deposit: row.deposit,
          price_negotiable: row.price_negotiable,
        },
      };
    },
    [profile],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (add && !loading && profile && !locked) setShowAddProperty(true);
  }, [add, loading, profile, locked]);

  const propertyByApplication = useMemo(
    () => new Map(properties.filter((p) => p.application_id).map((p) => [p.application_id!, p])),
    [properties],
  );
  useEffect(() => {
    const key = edit ? `property:${edit}` : editApp ? `application:${editApp}` : null;
    if (!key || handledEdit.current === key || loading || !profile) return;
    if (edit) {
      const property = properties.find((item) => item.id === edit);
      if (!property || !["published", "draft"].includes(property.status)) return;
      handledEdit.current = key;
      if (property.status === "draft") {
        void (async () => {
          const { data, error } = await supabase.rpc("my_current_property_review", {
            property: property.id,
          });
          const review = ownerCurrentReview.safeParse(data);
          if (error || review.success) {
            await navigate({
              to: "/seller/property/$propertyId",
              params: { propertyId: property.id },
              replace: true,
            });
            return;
          }
          editLive(property);
          setEditingApplication(listingInput(property, true));
        })();
      } else {
        editLive(property);
        setEditingApplication(listingInput(property, true));
      }
    } else if (editApp) {
      const application = applications.find(
        (item) => item.id === editApp && item.status === "changes_requested",
      );
      if (!application) return;
      handledEdit.current = key;
      setEditingApplication(application);
    }
  }, [edit, editApp, loading, profile, properties, applications, listingInput, navigate]);

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (password1.length < 12) {
      toast.error("Use at least 12 characters for this new password.");
      return;
    }
    if (password1 !== password2) {
      toast.error("The passwords do not match.");
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: password1 });
      if (error) throw error;
      toast.success("Password changed.");
      setPassword1("");
      setPassword2("");
      await load();
    } catch (error) {
      toast.error(authMessage(error, "Unable to update your password. Please try again."));
    } finally {
      setSaving(false);
    }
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
  if (!profile && !locked)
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
  if (locked || !profile || profile.must_change_password)
    return (
      <main className="grid min-h-screen place-items-center bg-background px-4 py-10">
        <section className="w-full max-w-lg rounded-2xl border bg-card p-6 shadow-card sm:p-8">
          <ShieldCheck className="h-7 w-7 text-primary" />
          <h1 className="mt-4 text-2xl font-semibold text-primary">
            Change your temporary password
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Use at least 12 characters for your new password.
          </p>
          <form onSubmit={changePassword} className="mt-5 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="new-password">New password</Label>
              <PasswordInput
                label="new password"
                id="new-password"
                autoComplete="new-password"
                minLength={12}
                required
                value={password1}
                onChange={(e) => setPassword1(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm-password">Confirm password</Label>
              <PasswordInput
                label="password confirmation"
                id="confirm-password"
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

  function actions(p?: Property) {
    if (!p || !["published", "draft", "archived"].includes(p.status)) return null;
    const r = p.revision;
    return (
      <div className="mt-4 space-y-2 text-sm">
        {r && (
          <p className="rounded-md bg-secondary p-3">
            <strong className="capitalize">Update · {r.status.replaceAll("_", " ")}</strong>
            {r.remarks && <span className="block break-words">Team note: {r.remarks}</span>}
            {r.stale && (
              <span className="block">
                The live listing changed. A new edit starts from the latest version.
              </span>
            )}
          </p>
        )}
        {p.status !== "archived" && r?.status !== "pending_review" && (
          <Button
            size="sm"
            onClick={() => {
              editLive(p);
              setEditingApplication(listingInput(p, true));
              window.scrollTo(0, 0);
            }}
          >
            <Pencil className="mr-2 size-4" />
            Edit Property
          </Button>
        )}
        <details className="rounded-md border p-3">
          <summary className="cursor-pointer font-medium">
            {p.status === "archived" ? "Request restoration" : "Property availability"}
          </summary>
          <form
            className="mt-3 space-y-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const call = supabase.rpc as unknown as (
                name: string,
                args: Record<string, string>,
              ) => Promise<{ error: { message: string } | null }>;
              const { error } = await call("request_property_status", {
                pid: p.id,
                requested: String(form.get("requested")),
                reason: String(form.get("reason")),
              });
              if (error) toast.error("Unable to send request. Refresh and try again.");
              else {
                toast.success("Request sent to the Nimra team.");
                window.location.reload();
              }
            }}
          >
            <select
              name="requested"
              className="h-10 w-full rounded-md border bg-background px-3 pr-10"
            >
              {p.status === "archived" ? (
                <option value="restore">Restore listing</option>
              ) : (
                <>
                  <option value="unpublish">Temporarily unpublish</option>
                  <option value="archive">Remove listing</option>
                  <option value={p.purpose === "sell" ? "sold" : "rented"}>
                    Property {p.purpose === "sell" ? "sold" : "rented"}
                  </option>
                </>
              )}
            </select>
            <input
              name="reason"
              required
              minLength={5}
              placeholder="Reason for the request"
              aria-label="Reason for the request"
              className="h-10 w-full rounded-md border bg-background px-3"
            />
            <Button type="submit" variant="outline">
              Send request
            </Button>
          </form>
        </details>
      </div>
    );
  }
  const propertyCorrections = applications.filter(
    (application) =>
      application.status === "changes_requested" && !propertyByApplication.has(application.id),
  );
  const revisionCorrections = properties.filter(
    (property) => property.revision?.status === "changes_requested",
  );
  return (
    <main className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <Link to="/" className="text-sm font-semibold text-primary">
              Nimra Properties
            </Link>
            <p className="text-xs text-muted-foreground">Owner account</p>
          </div>
          <OwnerNavigation />
          <div className="flex min-w-0 items-center gap-1">
            <CustomerNotifications role="seller" />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" aria-label="Open profile menu">
                  <UserRound className="mr-2 h-4 w-4" />
                  <span className="max-w-32 truncate">{profile.full_name || "My profile"}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel>{profile.email}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link to="/seller/photoshoots">My Photoshoots</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/seller/availability">My Availability</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/seller/profile">My Profile</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/seller/change-password">Change Password</Link>
                </DropdownMenuItem>
                <CustomerPortalSwitch target="buyer" menu />
                <PwaCustomerMenuItems />
                <DropdownMenuItem onSelect={() => void signOut()}>
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 py-8">
        {showAddProperty || editingApplication ? (
          <SellerPropertyForm
            {...(editingLive
              ? {
                  revision: {
                    pid: editingLive.id,
                    listed_at: editingLive.updated_at,
                    expected: editingLive.revision?.version ?? null,
                    restart: !!editingLive.revision?.stale,
                  },
                }
              : {})}
            key={editingApplication?.id ?? "new-property"}
            {...(editingApplication ? { initialApplication: editingApplication } : {})}
            onCancel={() => {
              setShowAddProperty(false);
              editLive(null);
              setEditingApplication(null);
              void navigate({ to: "/seller/dashboard", search: {} });
            }}
            onSubmitted={() => {
              setShowAddProperty(false);
              editLive(null);
              setEditingApplication(null);
              void navigate({ to: "/seller/dashboard", search: {} });
              void load();
            }}
          />
        ) : (
          <>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-gold">
                  Owner dashboard
                </p>
                <h1 className="mt-1 text-3xl font-semibold text-primary">
                  Welcome, {profile.full_name || "Owner"}
                </h1>
                <p className="mt-2 text-sm text-muted-foreground">
                  Track property reviews and manage your account.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline">
                  <Link to="/seller/assistance">Request Service</Link>
                </Button>
                <Button onClick={() => setShowAddProperty(true)}>
                  <Plus className="mr-2 h-4 w-4" /> Add Property
                </Button>
              </div>
            </div>
            {(propertyCorrections.length > 0 || revisionCorrections.length > 0) && (
              <section
                aria-labelledby="owner-action-heading"
                className="mt-6 rounded-xl border border-gold/30 bg-gold-soft/40 p-4"
              >
                <h2 id="owner-action-heading" className="text-lg font-semibold text-primary">
                  Action required
                </h2>
                <ul className="mt-2 space-y-2">
                  {[...propertyCorrections, ...revisionCorrections].map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-sm"
                    >
                      <span>Nimra requested changes to {item.title}.</span>
                      <Link
                        to="/seller/property/$propertyId"
                        params={{ propertyId: item.id }}
                        className="font-medium text-primary underline underline-offset-4"
                      >
                        Review changes
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-xl border bg-card p-5">
                <p className="text-sm text-muted-foreground">Total properties</p>
                <p className="mt-2 text-3xl font-semibold text-primary">
                  {properties.length +
                    applications.filter(
                      (app) => !properties.some((property) => property.application_id === app.id),
                    ).length}
                </p>
              </div>
              <div className="rounded-xl border bg-card p-5">
                <p className="text-sm text-muted-foreground">Published properties</p>
                <p className="mt-2 text-3xl font-semibold text-primary">
                  {properties.filter((property) => property.status === "published").length}
                </p>
              </div>
              <div className="rounded-xl border bg-card p-5">
                <p className="text-sm text-muted-foreground">Seeker interest</p>
                <p className="mt-2 text-3xl font-semibold text-primary">
                  {properties.reduce(
                    (sum, p) => sum + (p.status === "published" ? p.interest_count : 0),
                    0,
                  )}
                </p>
              </div>
              <Link
                to="/seller/visits"
                className="rounded-xl border bg-card p-5 hover:bg-secondary"
              >
                <p className="text-sm text-muted-foreground">Upcoming site visits</p>
                <p className="mt-2 text-3xl font-semibold text-primary">
                  {
                    appointments.filter(
                      (item) =>
                        item.kind === "visit" &&
                        item.status === "scheduled" &&
                        item.start &&
                        new Date(item.start) > new Date(),
                    ).length
                  }
                </p>
              </Link>
              <Link
                to="/seller/my-properties"
                className="rounded-xl border bg-card p-5 hover:bg-secondary"
              >
                <p className="text-sm text-muted-foreground">Property views</p>
                <p className="mt-2 text-3xl font-semibold text-primary">
                  {activity
                    ? Object.values(activity).reduce((total, item) => total + item.views, 0)
                    : "—"}
                </p>
              </Link>
            </section>
            <div className="mt-6">
              <OwnerAgenda />
            </div>
            <section className="mt-6 rounded-xl border bg-card p-5">
              <h2 className="text-lg font-semibold text-primary">Manage your account</h2>
              <div className="mt-3 flex flex-wrap gap-3 text-sm">
                <Link to="/seller/availability" className="text-primary underline">
                  Update availability
                </Link>
                <Link to="/seller/photoshoots" className="text-primary underline">
                  Manage photoshoots
                </Link>
                <Link to="/seller/assistance" className="text-primary underline">
                  Get help listing
                </Link>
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
                <Link
                  to="/seller/my-properties"
                  className="text-sm font-medium text-primary underline"
                >
                  View all properties
                </Link>
              </div>
              {!applications.length && !properties.length ? (
                <div className="rounded-xl border border-dashed bg-card p-10 text-center">
                  <Building2 className="mx-auto h-9 w-9 text-muted-foreground" />
                  <h3 className="mt-3 font-semibold text-primary">No properties yet</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Start by submitting a property for review.
                  </p>
                  <Button className="mt-4" onClick={() => setShowAddProperty(true)}>
                    <Plus className="mr-2 h-4 w-4" />
                    List a property
                  </Button>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {properties
                    .filter((p) => !p.application_id)
                    .slice(0, 3)
                    .map((p) => (
                      <article className="rounded-xl border bg-card p-5" key={p.id}>
                        <h3 className="font-semibold">{p.title}</h3>
                        <p>{p.ref_code}</p>
                        <Link
                          className="text-sm font-medium text-primary underline"
                          to="/seller/property/$propertyId"
                          params={{ propertyId: p.id }}
                        >
                          View details
                        </Link>
                        {actions(p)}
                      </article>
                    ))}
                  {applications.slice(0, 3).map((app) => {
                    const property = propertyByApplication.get(app.id);
                    return (
                      <article key={app.id} className="rounded-xl border bg-card p-5">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-xs text-muted-foreground">
                              {property?.ref_code ?? app.ref_code ?? "Property submission"}
                            </p>
                            <h3 className="mt-1 font-semibold text-primary">
                              {property?.title ?? app.title}
                            </h3>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {property?.locality ?? app.locality}, {app.city}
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
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-sm">
                          <span className="text-muted-foreground">
                            {property?.status === "published" ? (
                              <>
                                <Eye className="mr-1 inline h-4 w-4" />
                                {property.interest_count} interested
                              </>
                            ) : app.status === "pending_review" ||
                              app.status === "under_verification" ? (
                              "Our team is reviewing this submission."
                            ) : (
                              app.status.replaceAll("_", " ")
                            )}
                          </span>
                          <Link
                            to="/seller/property/$propertyId"
                            params={{ propertyId: property?.id ?? app.id }}
                            className="flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
                          >
                            View details <ArrowRight className="h-4 w-4" />
                          </Link>
                          {app.status === "changes_requested" && !property && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setShowAddProperty(false);
                                setEditingApplication(app);
                              }}
                            >
                              <Pencil className="mr-1.5 h-4 w-4" /> Edit application
                            </Button>
                          )}
                          {property?.status === "published" && (
                            <Link
                              className="flex items-center gap-1 font-medium text-primary"
                              to="/properties/$slug"
                              params={{ slug: property.slug }}
                            >
                              View live listing <ArrowRight className="h-4 w-4" />
                            </Link>
                          )}
                        </div>
                        {actions(property)}
                        {!property && app.admin_notes && (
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
          </>
        )}
      </div>
      <div className="pb-16 md:pb-0">
        <OwnerDock />
      </div>
    </main>
  );
}
import { OwnerDock } from "@/components/ui/customer-dock";
