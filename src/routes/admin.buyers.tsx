import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
export const Route = createFileRoute("/admin/buyers")({ component: Buyers });
function Buyers() {
  const [rows, set] = useState<Tables<"buyer_profiles">[]>([]),
    [counts, add] = useState<Record<string, number>>({}),
    [search, filter] = useState("");
  useEffect(() => {
    void (async () => {
      const [buyers, leads] = await Promise.all([
        supabase.from("buyer_profiles").select("*").order("created_at", { ascending: false }),
        supabase.from("enquiries").select("buyer_id"),
      ]);
      set(buyers.data ?? []);
      const next: Record<string, number> = {};
      for (const l of leads.data ?? [])
        if (l.buyer_id) next[l.buyer_id] = (next[l.buyer_id] ?? 0) + 1;
      add(next);
    })();
  }, []);
  const visible = rows.filter((r) =>
    `${r.full_name} ${r.email} ${r.phone}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <AdminShell>
      <h1 className="text-3xl font-semibold text-primary">Buyers</h1>
      <p className="mt-2 text-muted-foreground">Registered buyer accounts and contact details.</p>
      <input
        className="mt-5 h-10 rounded-md border bg-background px-3"
        aria-label="Search buyers"
        placeholder="Search buyers"
        value={search}
        onChange={(e) => filter(e.target.value)}
      />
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
            {visible.map((r) => (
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
    </AdminShell>
  );
}
