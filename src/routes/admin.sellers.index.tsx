import { AdminRecordFilters } from "@/components/admin/RecordFilters";
import { RecordPagination } from "@/components/admin/RecordPagination";
import { useAdminRecordFilters, useRecordPage } from "@/lib/admin-record-filters";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { toast } from "sonner";
import { AdminShell } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin/sellers/")({
  head: () => ({ meta: [{ title: "Seller accounts | Nimra Properties" }] }),
  component: Sellers,
});

type Seller = {
  id: string;
  auth_user_id: string | null;
  email: string | null;
  full_name: string;
  phone: string | null;
  listing_count: number;
  published: number;
  pending: number;
  created_at: string;
};
function Sellers() {
  const dates = useAdminRecordFilters("owners");
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [filter, setFilter] = useState("All Owners");
  const [query, setQuery] = useState("");
  const [account, setAccount] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    void (async () => {
      const [contacts, profiles, roles, listings, apps, updates] = await Promise.all([
        supabase.rpc("admin_seller_contacts"),
        supabase.from("seller_profiles").select("*"),
        supabase.from("user_roles").select("user_id"),
        supabase
          .from("properties")
          .select("id,seller_contact_id,seller_user_id,status,application_id")
          .is("deleted_at", null),
        supabase
          .from("seller_applications")
          .select("id,seller_contact_id,owner_user_id,status,property_id"),
        supabase.rpc("pending_revisions"),
      ]);
      setLoading(false);
      if (
        contacts.error ||
        profiles.error ||
        roles.error ||
        listings.error ||
        apps.error ||
        updates.error
      )
        return void toast.error("Unable to load the directory");
      const registered = profiles.data.filter(
        (p) => !roles.data.some((r) => r.user_id === p.user_id),
      );
      const rows = [
        ...registered.map((p) => ({
          id: contacts.data.find((c) => c.auth_user_id === p.user_id)?.id ?? p.user_id,
          auth_user_id: p.user_id,
          full_name: p.full_name,
          email: p.email,
          phone: p.phone,
          created_at: p.created_at,
        })),
        ...contacts.data.filter((c) => !c.auth_user_id),
      ];
      const pendingIds = new Set((updates.data as unknown as { id: string }[]).map((r) => r.id));
      setSellers(
        rows.map((row) => {
          const owned = listings.data.filter(
            (p) =>
              p.seller_contact_id === row.id ||
              (row.auth_user_id && p.seller_user_id === row.auth_user_id),
          );
          const submitted = apps.data.filter(
            (a) =>
              (a.seller_contact_id === row.id ||
                (row.auth_user_id && a.owner_user_id === row.auth_user_id)) &&
              !a.property_id &&
              !owned.some((p) => p.application_id === a.id) &&
              a.status !== "rejected",
          );
          return {
            ...row,
            listing_count: owned.length + submitted.length,
            published: owned.filter((p) => p.status === "published").length,
            pending:
              submitted.length +
              owned.filter((p) => p.status === "draft" || pendingIds.has(p.id)).length,
          };
        }),
      );
    })();
  }, []);
  const filters = [
    "All Owners",
    "Owners With Properties",
    "Registered Owners Without Properties",
    "Owners With Published Properties",
    "Owners With Pending Listings",
  ];
  const visible = sellers
    .filter(
      (s) =>
        dates.matches(s.created_at) &&
        (!account || (account === "registered" ? !!s.auth_user_id : !s.auth_user_id)) &&
        [s.full_name, s.email, s.phone, s.id].some((value) =>
          (value ?? "").toLowerCase().includes(query.trim().toLowerCase()),
        ) &&
        [
          true,
          s.listing_count > 0,
          s.auth_user_id && s.listing_count === 0,
          s.published > 0,
          s.pending > 0,
        ][filters.indexOf(filter)],
    )
    .sort((left, right) => dates.compare(left.created_at, right.created_at));
  const page = useRecordPage(visible);
  return (
    <AdminShell>
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-gold">Directory</p>
        <h1 className="mt-1 text-3xl font-semibold text-primary">Owners</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Seller contacts and their listings. Contacts can exist without a seller login.
        </p>
      </header>
      <select
        aria-label="Filter sellers"
        className="mt-4 h-10 rounded-md border pl-3 pr-10"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      >
        {filters.map((f) => (
          <option key={f}>{f}</option>
        ))}
      </select>
      <div className="mt-3 flex flex-wrap gap-2">
        <input
          aria-label="Search Owners"
          placeholder="Name, phone, email or reference"
          className="h-10 rounded border bg-background px-3"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          className="h-10 rounded border bg-background px-3 pr-8"
          aria-label="Owner account status"
          value={account}
          onChange={(event) => setAccount(event.target.value)}
        >
          <option value="">All account statuses</option>
          <option value="registered">Registered Owners</option>
          <option value="contact">Contact only</option>
        </select>
      </div>
      <div className="my-3">
        <AdminRecordFilters
          filters={dates}
          label="Registered"
          onReset={() => {
            setFilter("All Owners");
            setQuery("");
            setAccount("");
          }}
        />
      </div>
      {loading ? (
        <p className="mt-8 text-sm text-muted-foreground">Loading sellers…</p>
      ) : visible.length === 0 ? (
        <div className="mt-7 rounded-xl border border-dashed bg-card p-10 text-center">
          <Users className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">No matching sellers.</p>
        </div>
      ) : (
        <div className="mt-6 overflow-hidden rounded-xl border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-secondary/60 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Seller</th>
                  <th className="px-4 py-3 font-medium">Email</th>
                  <th className="px-4 py-3 font-medium">Phone</th>
                  <th className="px-4 py-3 font-medium">Properties</th>
                  <th className="px-4 py-3 font-medium">Registered / Added</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {page.items.map((seller) => (
                  <tr key={seller.id} className="transition-colors hover:bg-secondary/30">
                    <td className="px-4 py-4 font-medium">
                      <Link
                        to="/admin/sellers/$sellerId"
                        params={{ sellerId: seller.id }}
                        className="text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {seller.full_name || "Seller"}
                      </Link>
                    </td>
                    <td className="px-4 py-4">{seller.email || "—"}</td>
                    <td className="px-4 py-4">{seller.phone || "—"}</td>
                    <td className="px-4 py-4">
                      <Badge variant="secondary">
                        {seller.listing_count}{" "}
                        {seller.listing_count === 1 ? "property" : "properties"}
                      </Badge>
                      <span className="block text-xs">
                        {seller.published} published · {seller.pending} pending
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-muted-foreground">
                      {new Date(seller.created_at).toLocaleDateString("en-IN")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <RecordPagination page={page.page} pages={page.pages} select={page.select} />
    </AdminShell>
  );
}
