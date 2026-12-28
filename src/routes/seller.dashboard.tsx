import { Engagement } from "@/components/property/Engagement";
import { Appointments } from "@/components/Appointments";
import { TermsSummary, SellerAvailability } from "@/components/property/ListingTerms";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { authMessage } from "@/lib/seller-auth";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SellerPropertyForm, type ApplicationInput } from "@/components/seller/SellerPropertyForm";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  head: () => ({ meta: [{ title: "Seller dashboard | Nimra Properties" }] }),
  component: SellerDashboard,
});

type Application = ApplicationInput;
type Property = Pick<
  Tables<"properties">,
  | "ref_code"
  | "amenities"
  | "photo_metadata"
  | "builtup_area"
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
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<Tables<"seller_profiles"> | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [saving, setSaving] = useState(false);
  const [locked, setLocked] = useState(false);
  const [password1, setPassword1] = useState("");
  const [password2, setPassword2] = useState("");
  const [showAddProperty, setShowAddProperty] = useState(false);
  const [editingLive, editLive] = useState<Property | null>(null);
  const [editingApplication, setEditingApplication] = useState<Application | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [selectedApplication, setSelectedApplication] = useState<Application | null>(null);

  const load = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      toast.error("Please sign in to access your seller account.");
      await navigate({ to: "/seller/login" });
      return;
    }
    const kind = await supabase.rpc("customer_kind");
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
    if (kind.data === "buyer") {
      await navigate({ to: "/buyer/dashboard" });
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
      supabase.rpc("my_listings"),
    ]);
    if (profileError || appError || propertyError)
      toast.error("Could not load your seller account. Please try again.");
    setProfile(p);
    setApplications(apps ?? []);
    setProperties((ownedProperties ?? []) as unknown as Property[]);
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

  function listingInput(p: Property, proposal = false): Application {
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
      owner_name: profile!.full_name,
      owner_phone: profile!.phone,
      admin_notes: p.revision?.remarks || null,
      details: {
        description: row.description,
        address: row.address,
        bhk: row.bhk,
        carpet_area: row.carpet_area,
        builtup_area: row.builtup_area,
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
  }
  function actions(p?: Property) {
    if (!p || !["published", "archived"].includes(p.status)) return null;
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
        {r?.status !== "pending_review" && (
          <Button
            size="sm"
            onClick={() => {
              setSelectedApplication(null);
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
          <summary className="cursor-pointer font-medium">{p.status === "archived" ? "Request restoration" : "Property availability"}</summary>
          <form className="mt-3 space-y-2" onSubmit={async e=>{
            e.preventDefault();
            const form=new FormData(e.currentTarget);
            const call=supabase.rpc as unknown as (name:string,args:Record<string,string>)=>Promise<{error:{message:string}|null}>;
            const {error}=await call("request_property_status",{pid:p.id,requested:String(form.get("requested")),reason:String(form.get("reason"))});
            if(error) toast.error("Unable to send request. Refresh and try again.");
            else {toast.success("Request sent to the Nimra team.");window.location.reload()}
          }}>
            <select name="requested" className="h-10 w-full rounded-md border bg-background px-3 pr-10">
              {p.status === "archived" ? <option value="restore">Restore listing</option> : <>
                <option value="unpublish">Temporarily unpublish</option>
                <option value="archive">Remove listing</option>
                <option value={p.purpose === "sell" ? "sold" : "rented"}>Property {p.purpose === "sell" ? "sold" : "rented"}</option>
              </>}
            </select>
            <input name="reason" required minLength={5} placeholder="Reason for the request" aria-label="Reason for the request" className="h-10 w-full rounded-md border bg-background px-3"/>
            <Button type="submit" variant="outline">Send request</Button>
          </form>
        </details>
      </div>
    );
  }
  const selectedProperty = properties.find(
    (p) => (p.application_id ?? p.id) === selectedApplication?.id,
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
              <DropdownMenuItem
                onSelect={() => {
                  setEditingProfile(false);
                  setProfileOpen(true);
                }}
              >
                My profile
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void signOut()}>
                <LogOut className="mr-2 h-4 w-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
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
            }}
            onSubmitted={() => {
              setShowAddProperty(false);
              editLive(null);
              setEditingApplication(null);
              void load();
            }}
          />
        ) : (
          <>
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
              <Button disabled={activeCount >= 2} onClick={() => setShowAddProperty(true)}>
                <Plus className="mr-2 h-4 w-4" />
                Add property <span className="ml-1 text-xs">({activeCount}/2)</span>
              </Button>
            </div>
            {activeCount >= 2 && (
              <p className="mt-4 rounded-lg border border-gold/30 bg-gold-soft/40 p-3 text-sm">
                You have reached the limit of two active properties. Rejected or withdrawn
                properties do not count.
              </p>
            )}
            <section className="mt-6 grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border bg-card p-5">
                <p className="text-sm text-muted-foreground">Active properties</p>
                <p className="mt-2 text-3xl font-semibold text-primary">
                  {activeCount}{" "}
                  <span className="text-base font-normal text-muted-foreground">/ 2</span>
                </p>
              </div>
              <div className="rounded-xl border bg-card p-5">
                <p className="text-sm text-muted-foreground">Awaiting review</p>
                <p className="mt-2 text-3xl font-semibold text-primary">
                  {applications.filter((a) =>
                    ["pending_review", "under_verification", "ready_to_publish"].includes(a.status),
                  ).length +
                    properties.filter((p) => p.revision?.status === "pending_review").length}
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
            <Appointments role="seller" properties={properties} />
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
                  <Button className="mt-4" onClick={() => setShowAddProperty(true)}>
                    <Plus className="mr-2 h-4 w-4" />
                    List a property
                  </Button>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {properties
                    .filter((p) => !p.application_id)
                    .map((p) => (
                      <article className="rounded-xl border bg-card p-5" key={p.id}>
                        <h3 className="font-semibold">{p.title}</h3>
                        <p>{p.ref_code}</p>
                        <Button
                          variant="link"
                          onClick={() => setSelectedApplication(listingInput(p))}
                        >
                          View details
                        </Button>
                        {actions(p)}
                        <SellerAvailability key={p.updated_at} property={p} refresh={load} />
                      </article>
                    ))}
                  {applications.map((app) => {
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
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedApplication(property ? listingInput(property) : app)
                            }
                            className="flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
                          >
                            View details <ArrowRight className="h-4 w-4" />
                          </button>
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
                        {property && (
                          <SellerAvailability
                            property={property}
                            key={property.updated_at}
                            refresh={load}
                          />
                        )}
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
      <Dialog
        open={profileOpen}
        onOpenChange={(open) => {
          setProfileOpen(open);
          if (!open) setEditingProfile(false);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>My profile</DialogTitle>
            <DialogDescription>
              Contact details used for your seller account and property reviews.
            </DialogDescription>
          </DialogHeader>
          {editingProfile ? (
            <form onSubmit={updateProfile} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="profile-name">Name</Label>
                <Input
                  id="profile-name"
                  name="full_name"
                  required
                  defaultValue={profile.full_name}
                />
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
              <Button
                type="button"
                variant="ghost"
                className="sm:col-span-2"
                onClick={() => setEditingProfile(false)}
              >
                Cancel
              </Button>
            </form>
          ) : (
            <div className="space-y-4 text-sm">
              <ProfileDetail label="Name" value={profile.full_name} />
              <ProfileDetail label="Email" value={profile.email} />
              <ProfileDetail label="Phone" value={profile.phone} />
              <ProfileDetail label="Alternate phone" value={profile.alternate_phone} />
              <ProfileDetail label="Address" value={profile.address} />
              <Button className="w-full" onClick={() => setEditingProfile(true)}>
                Edit profile
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!selectedApplication}
        onOpenChange={(open) => {
          if (!open) setSelectedApplication(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {selectedApplication && (
            <>
              <DialogHeader>
                <DialogTitle>{selectedApplication.title}</DialogTitle>
                <DialogDescription>
                  {selectedApplication.ref_code ?? "Property submission"} ·{" "}
                  {statusLabel(selectedApplication, selectedProperty)}
                </DialogDescription>
              </DialogHeader>
              {selectedProperty && <Engagement id={selectedProperty.id} />}
              {actions(selectedProperty)}
              <SellerApplicationDetails application={selectedApplication} />
              <TermsSummary
                data={
                  propertyByApplication.get(selectedApplication.id) ?? selectedApplication.details
                }
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}

function ProfileDetail({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="border-b pb-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 break-words font-medium">{value || "Not provided"}</p>
    </div>
  );
}

function SellerApplicationDetails({ application }: { application: Application }) {
  const details =
    application.details && typeof application.details === "object"
      ? (application.details as Record<string, unknown>)
      : {};
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    let active = true;
    if (application.photo_paths?.length)
      void supabase.storage
        .from("property-photos")
        .createSignedUrls(application.photo_paths, 3600)
        .then(({ data }) => {
          if (active)
            setUrls(
              Object.fromEntries(
                (data ?? []).flatMap((p) => (p.path && p.signedUrl ? [[p.path, p.signedUrl]] : [])),
              ),
            );
        });
    return () => {
      active = false;
    };
  }, [application.photo_paths]);
  const photos = Array.isArray(application.photo_paths)
    ? application.photo_paths.filter((path): path is string => typeof path === "string")
    : [];
  const fields: [string, unknown][] = [
    ["Category", application.category],
    ["Purpose", application.purpose],
    ["Property type", application.property_type],
    ["Locality", `${application.locality ?? ""}${application.city ? `, ${application.city}` : ""}`],
    [
      "Expected price",
      application.expected_price == null
        ? null
        : `₹${Number(application.expected_price).toLocaleString("en-IN")}`,
    ],
    ["Carpet area", details["carpet_area"] ? `${details["carpet_area"]} sq ft` : null],
    ["Bedrooms / configuration", details["bhk"]],
    ["Property address", details["address"]],
    ["Description", details["description"]],
    ["Amenities", Array.isArray(details["amenities"]) ? details["amenities"].join(", ") : null],
  ];
  return (
    <div className="space-y-4">
      {photos.length ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {photos.map((path) => (
            <img
              key={path}
              src={urls[path]}
              alt={`Uploaded property photo for ${application.title}`}
              className="aspect-[4/3] w-full rounded-lg object-cover"
              loading="lazy"
            />
          ))}
        </div>
      ) : (
        <p className="rounded-lg bg-secondary p-4 text-sm text-muted-foreground">
          No photos were included with this submission.
        </p>
      )}
      <dl className="grid gap-3 sm:grid-cols-2">
        {fields.map(([label, value]) => (
          <div key={label} className="rounded-lg bg-secondary/60 p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 break-words text-sm">
              {value == null || value === "" ? "Not provided" : String(value)}
            </dd>
          </div>
        ))}
      </dl>
      {application.admin_notes && (
        <div className="rounded-lg border border-gold/40 bg-gold-soft/40 p-3 text-sm">
          <p className="font-medium">Update from Nimra Properties</p>
          <p className="mt-1">{application.admin_notes}</p>
        </div>
      )}
    </div>
  );
}
