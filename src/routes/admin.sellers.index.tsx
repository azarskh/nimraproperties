import { AdminContactActions } from "@/components/admin/AdminContactActions";
import { useRecordPreference } from "@/lib/admin-record-filters";
import { RecordTable } from "@/components/ui/record-table";
import { AdminRecordFilters } from "@/components/admin/RecordFilters";
import { RecordPagination } from "@/components/admin/RecordPagination";
import { useAdminRecordFilters, useRecordPage } from "@/lib/admin-record-filters";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { toast } from "sonner";
import { AdminShell } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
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
  is_active: boolean;
};
function Sellers() {
  const navigate = useNavigate();
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const dates = useAdminRecordFilters("owners");
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [filter, setFilter] = useRecordPreference("owners:filter", "All Owners");
  const [query, setQuery] = useRecordPreference("owners:query", "");
  const [account, setAccount] = useRecordPreference("owners:account", "");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    void (async () => {
      const [contacts, listings, apps, updates] = await Promise.all([
        supabase.rpc("admin_owner_records"),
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
      if (contacts.error || listings.error || apps.error || updates.error)
        return void toast.error("Unable to load the directory");
      const rows = contacts.data;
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
        (!account ||
          (account === "registered"
            ? !!s.auth_user_id && s.is_active
            : account === "inactive"
              ? !s.is_active
              : !s.auth_user_id && s.is_active)) &&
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
  const page = useRecordPage(visible, 30, "owners");
  return (
    <AdminShell>
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-gold">Directory</p>
        <h1 className="mt-1 text-3xl font-semibold text-primary">Owners</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Seller contacts and their listings. Contacts can exist without a seller login.
        </p>
        <Button type="button" className="mt-3" onClick={() => setCreateOpen(true)}>
          Add Owner contact
        </Button>
      </header>
      <Dialog
        open={createOpen}
        onOpenChange={(value) => {
          if (!creating) setCreateOpen(value);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Owner contact</DialogTitle>
            <DialogDescription>
              Create a contact first. If needed, verify their identity and share an account setup
              link from their details page.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={async (event) => {
              event.preventDefault();
              if (creating) return;
              const form = new FormData(event.currentTarget);
              const field = (key: string) => String(form.get(key) ?? "");
              setCreating(true);
              try {
                const result = await supabase.rpc("admin_create_owner_contact", {
                  owner_name: field("name"),
                  owner_email: field("email"),
                  owner_phone: field("phone"),
                  owner_alternate_phone: field("alternate"),
                  owner_address: field("address"),
                });
                if (result.error || !result.data) throw Error();
                setCreateOpen(false);
                await navigate({
                  to: "/admin/sellers/$sellerId",
                  params: { sellerId: result.data },
                });
              } catch {
                toast.error("Could not add the Owner. Enter a name and unique email or mobile.");
              } finally {
                setCreating(false);
              }
            }}
          >
            <label className="block space-y-1 text-sm">
              <span>Owner name</span>
              <Input name="name" minLength={2} maxLength={100} required />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Email</span>
              <Input name="email" type="email" maxLength={254} />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Phone</span>
              <Input name="phone" type="tel" maxLength={32} />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Alternate phone</span>
              <Input name="alternate" type="tel" maxLength={32} />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Address</span>
              <Input name="address" maxLength={500} />
            </label>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={creating}
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? "Creating…" : "Create contact"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <div className="mt-3 flex flex-wrap gap-2">
        <input
          aria-label="Search Owners"
          placeholder="Name, phone, email or reference"
          className="h-10 rounded border bg-background px-3"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="my-3">
        <AdminRecordFilters
          fields={
            <>
              <label className="grid gap-1 text-sm">
                Filter sellers
                <select
                  aria-label="Filter sellers"
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                  defaultValue={filter}
                  name="filter"
                >
                  {filters.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                Owner account status
                <select
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                  aria-label="Owner account status"
                  defaultValue={account}
                  name="account"
                >
                  <option value="">All account statuses</option>
                  <option value="registered">Registered Owners</option>
                  <option value="contact">Contact only</option>
                  <option value="inactive">Deactivated Owners</option>
                </select>
              </label>
            </>
          }
          onApply={(form) => {
            setFilter(String(form.get("filter") ?? "All Owners"));
            setAccount(String(form.get("account") ?? ""));
          }}
          active={[
            filter !== "All Owners"
              ? { label: "Filter sellers · " + filter, clear: () => setFilter("All Owners") }
              : null,
            account !== ""
              ? { label: "Owner account status · " + account, clear: () => setAccount("") }
              : null,
          ].filter((item) => item !== null)}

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
            <RecordTable labels={["Owner", "Email", "Phone", "Properties", "Registered / added"]}>
              <thead
                role="rowgroup"
                className="bg-secondary/60 text-xs uppercase tracking-wide text-muted-foreground"
              >
                <tr role="row">
                  <th role="columnheader" className="px-4 py-3 font-medium">
                    Seller
                  </th>
                  <th role="columnheader" className="px-4 py-3 font-medium">
                    Email
                  </th>
                  <th role="columnheader" className="px-4 py-3 font-medium">
                    Phone
                  </th>
                  <th role="columnheader" className="px-4 py-3 font-medium">
                    Properties
                  </th>
                  <th role="columnheader" className="px-4 py-3 font-medium">
                    Registered / Added
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup" className="divide-y">
                {page.items.map((seller) => (
                  <tr
                    role="row"
                    key={seller.id}
                    className="transition-colors hover:bg-secondary/30"
                  >
                    <td role="cell" className="px-4 py-4 font-medium">
                      <div className="min-w-0">
                        <Link
                          to="/admin/sellers/$sellerId"
                          params={{ sellerId: seller.id }}
                          className="text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {seller.full_name || "Owner"}
                        </Link>
                        <span className="block text-xs text-muted-foreground">
                          {!seller.is_active
                            ? "Deactivated"
                            : seller.auth_user_id
                              ? "Active account"
                              : "Contact only"}
                        </span>
                      </div>
                    </td>
                    <td role="cell" className="px-4 py-4">
                      <div className="min-w-0">{seller.email || "—"}</div>
                    </td>
                    <td role="cell" className="px-4 py-4">
                      {seller.phone ? (
                        <AdminContactActions phone={seller.phone} path="/list-property" />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td role="cell" className="px-4 py-4">
                      <div className="min-w-0">
                        <Badge variant="secondary">
                          {seller.listing_count}{" "}
                          {seller.listing_count === 1 ? "property" : "properties"}
                        </Badge>
                        <span className="block text-xs">
                          {seller.published} published · {seller.pending} pending
                        </span>
                      </div>
                    </td>
                    <td role="cell" className="whitespace-nowrap px-4 py-4 text-muted-foreground">
                      <div className="min-w-0">
                        {new Date(seller.created_at).toLocaleDateString("en-IN", {
                          timeZone: "Asia/Kolkata",
                        })}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </RecordTable>
          </div>
        </div>
      )}
      <RecordPagination page={page.page} pages={page.pages} select={page.select} />
    </AdminShell>
  );
}
