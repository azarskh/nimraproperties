import { AdminContactActions } from "@/components/admin/AdminContactActions";
import { CustomerReset } from "@/components/admin/CustomerReset";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { AdminShell } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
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
function SellerDetail() {
  const { sellerId } = Route.useParams();
  const [seller, setSeller] = useState<Seller | null>(null);
  const [apps, setApps] = useState<App[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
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
    const contact = s.data?.find((item) => item.id === sellerId);
    if (contact) setSeller(contact);
    else {
      const profile = await supabase
        .from("seller_profiles")
        .select("*")
        .eq("user_id", sellerId)
        .maybeSingle();
      const roles = await supabase.from("user_roles").select("user_id").eq("user_id", sellerId);
      setSeller(
        profile.data && roles.data?.length === 0
          ? { ...profile.data, id: sellerId, auth_user_id: sellerId, listing_count: 0 }
          : null,
      );
    }
    setApps(a.data ?? []);
    setProperties(p.data ?? []);
    setLoading(false);
  }, [sellerId]);
  useEffect(() => {
    void load();
  }, [load]);

  if (loading)
    return (
      <AdminShell>
        <p className="text-sm text-muted-foreground">Loading Owner…</p>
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
          Back to Owners
        </Link>
        <p className="mt-6">Owner contact not found.</p>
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
        All Owners
      </Link>
      <header className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-gold">Owner contact</p>
          <h1 className="mt-1 text-3xl font-semibold text-primary">
            {seller.full_name || "Owner"}
          </h1>
          <p className="mt-2 break-all text-sm text-muted-foreground">
            {seller.email || "No email provided"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">
            {seller.auth_user_id ? "Owner account linked" : "Contact only · no login"}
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
              {(
                [
                  ["Email (unverified)", seller.email],
                  [
                    "Phone (unverified)",
                    seller.phone ? (
                      <AdminContactActions phone={seller.phone} path="/list-property" />
                    ) : (
                      "Not provided"
                    ),
                  ],
                  [
                    "Alternate phone",
                    seller.alternate_phone ? (
                      <AdminContactActions phone={seller.alternate_phone} path="/list-property" />
                    ) : (
                      "Not provided"
                    ),
                  ],
                  ["Address", seller.address || "Not provided"],
                  [
                    "Contact added",
                    new Date(seller.created_at).toLocaleDateString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    }),
                  ],
                ] as const
              ).map(([label, value]) => (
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
                      <StatusBadge status={item.status} />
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
          <CustomerReset id={seller.auth_user_id} email={seller.email ?? seller.full_name} />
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
    </AdminShell>
  );
}
