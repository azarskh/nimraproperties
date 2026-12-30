import { AdminRecordFilters } from "@/components/admin/RecordFilters";
import { RecordPagination } from "@/components/admin/RecordPagination";
import { useAdminRecordFilters, useRecordPage } from "@/lib/admin-record-filters";
import { createFileRoute, Link, Outlet, useChildMatches } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Input } from "@/components/ui/input";
export const Route = createFileRoute("/admin/buyers")({ component: BuyersRoute });
type GuestContact = {
  key: string;
  name: string;
  email: string;
  phone: string;
  count: number;
  latestId: string;
};
function BuyersRoute() {
  const children = useChildMatches();
  return children.length ? <Outlet /> : <Buyers />;
}

function Buyers() {
  const dates = useAdminRecordFilters("seekers");
  const [account, setAccount] = useState("");
  const [rows, set] = useState<Tables<"buyer_profiles">[]>([]),
    [counts, add] = useState<Record<string, number>>({}),
    [guests, setGuests] = useState<GuestContact[]>([]),
    [search, filter] = useState(""),
    [loading, setLoading] = useState(true),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    void (async () => {
      const [buyers, leads] = await Promise.all([
        supabase.from("buyer_profiles").select("*").order("created_at", { ascending: false }),
        supabase
          .from("enquiries")
          .select("id,buyer_id,name,email,phone,created_at")
          .order("created_at", { ascending: false }),
      ]);
      setFailed(!!buyers.error || !!leads.error);
      setLoading(false);
      set(buyers.data ?? []);
      const next: Record<string, number> = {};
      const guestMap = new Map<string, GuestContact>();
      for (const l of leads.data ?? []) {
        if (l.buyer_id) {
          next[l.buyer_id] = (next[l.buyer_id] ?? 0) + 1;
          continue;
        }
        const key = l.email?.trim().toLowerCase() || l.phone?.replace(/\D/g, "") || l.id;
        const previous = guestMap.get(key);
        if (previous) previous.count += 1;
        else
          guestMap.set(key, {
            key,
            name: l.name,
            email: l.email ?? "",
            phone: l.phone ?? "",
            count: 1,
            latestId: l.id,
          });
      }
      add(next);
      setGuests([...guestMap.values()]);
    })();
  }, []);
  const visible = rows
    .filter(
      (r) =>
        dates.matches(r.created_at) &&
        (!account || r.must_change_password === (account === "locked")) &&
        `${r.full_name} ${r.email} ${r.phone} ${r.user_id}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((left, right) => dates.compare(left.created_at, right.created_at));
  const visibleGuests = guests.filter((r) =>
    `${r.name} ${r.email} ${r.phone}`.toLowerCase().includes(search.toLowerCase()),
  );
  const page = useRecordPage(visible);
  return (
    <AdminShell>
      <h1 className="text-3xl font-semibold text-primary">Seekers</h1>
      <p className="mt-2 text-muted-foreground">
        Registered buyers and guest contacts who have enquired.
      </p>
      <Input
        className="mt-5 max-w-md"
        aria-label="Search buyers"
        placeholder="Search buyers"
        value={search}
        onChange={(e) => filter(e.target.value)}
      />
      <select
        className="mt-3 h-10 rounded border bg-background px-3 pr-8"
        aria-label="Seeker account status"
        value={account}
        onChange={(event) => setAccount(event.target.value)}
      >
        <option value="">All account statuses</option>
        <option value="active">Ready to sign in</option>
        <option value="locked">Password change required</option>
      </select>
      <div className="my-3">
        <AdminRecordFilters
          filters={dates}
          label="Registered"
          onReset={() => {
            filter("");
            setAccount("");
          }}
        />
      </div>
      {failed && (
        <p role="alert" className="mt-4 text-destructive">
          Could not load all buyer records. Refresh to try again.
        </p>
      )}
      {loading && <p className="mt-4 text-sm text-muted-foreground">Loading buyers…</p>}
      <p className="my-3 text-sm text-muted-foreground">{visible.length} registered buyers</p>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[580px] text-left text-sm">
          <thead className="bg-secondary">
            <tr>
              {["Buyer", "Email", "Phone", "Registered", "Enquiries"].map((h) => (
                <th className="p-3" key={h}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {page.items.map((r) => (
              <tr className="border-t" key={r.user_id}>
                <td className="p-3">
                  <Link
                    className="font-medium text-primary underline"
                    to="/admin/buyers/$buyerId"
                    params={{ buyerId: r.user_id }}
                  >
                    {r.full_name}
                  </Link>
                </td>
                <td className="p-3">{r.email}</td>
                <td className="p-3">{r.phone}</td>
                <td className="p-3">{new Date(r.created_at).toLocaleDateString("en-IN")}</td>
                <td className="p-3">{counts[r.user_id] ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length && <p className="p-6">No matching buyers.</p>}
      </div>
      <h2 className="mt-8 text-xl font-semibold text-primary">Guest contacts</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        No buyer account is linked to these enquiries. Contact details have not been independently
        verified.
      </p>
      <p className="my-3 text-sm text-muted-foreground">{visibleGuests.length} guest contacts</p>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[580px] text-left text-sm">
          <thead className="bg-secondary">
            <tr>
              {["Contact", "Email", "Phone", "Enquiries", "Latest enquiry"].map((title) => (
                <th className="p-3" key={title}>
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleGuests.map((contact) => (
              <tr className="border-t" key={contact.key}>
                <td className="p-3 font-medium">{contact.name}</td>
                <td className="p-3">{contact.email || "—"}</td>
                <td className="p-3">{contact.phone || "—"}</td>
                <td className="p-3">{contact.count}</td>
                <td className="p-3">
                  <Link
                    className="text-primary underline"
                    to="/admin/enquiries/$leadId"
                    params={{ leadId: contact.latestId }}
                  >
                    View enquiry
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visibleGuests.length && !loading && (
          <p className="p-6">No guest contacts match this search.</p>
        )}
      </div>
      <RecordPagination page={page.page} pages={page.pages} select={page.select} />
    </AdminShell>
  );
}
