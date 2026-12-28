import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Badge } from "@/components/ui/badge";
export const Route = createFileRoute("/admin/enquiries")({ component: Enquiries });
function Enquiries() {
  const [rows, set] = useState<Tables<"enquiries">[]>([]),
    [search, filter] = useState(""),
    [kind, tab] = useState("all");
  useEffect(() => {
    void supabase
      .from("enquiries")
      .select("*")
      .order("created_at", { ascending: false })
      .then(({ data }) => set(data ?? []));
  }, []);
  const visible = rows.filter(
    (r) =>
      (kind === "all" || r.kind === kind) &&
      `${r.name} ${r.ref_code} ${r.property_ref} ${r.email}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <AdminShell>
      <h1 className="text-3xl font-semibold text-primary">Enquiries & Interests</h1>
      <p className="mt-2 text-muted-foreground">Follow up with registered buyers and guests.</p>
      <div className="mt-5 flex flex-wrap gap-3">
        {["all", "enquiry", "interest"].map((k) => (
          <button
            key={k}
            onClick={() => tab(k)}
            className={`rounded-md px-4 py-2 capitalize ${kind === k ? "bg-primary text-primary-foreground" : "bg-secondary"}`}
          >
            {k}
          </button>
        ))}
        <input
          aria-label="Search leads"
          placeholder="Search reference or contact"
          className="h-10 rounded-md border px-3"
          value={search}
          onChange={(e) => filter(e.target.value)}
        />
      </div>
      <p className="my-3 text-sm text-muted-foreground">{visible.length} records</p>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[650px] text-left text-sm">
          <thead className="bg-secondary">
            <tr>
              {["Reference", "Buyer", "Property", "Type", "Received", "Status"].map((h) => (
                <th key={h} className="p-3">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="p-3">
                  <Link
                    className="font-medium text-primary underline"
                    to="/admin/enquiries/$leadId"
                    params={{ leadId: r.id }}
                  >
                    {r.ref_code}
                  </Link>
                </td>
                <td className="p-3">
                  {r.name}
                  <small className="block">{r.buyer_id ? "Registered" : "Guest"}</small>
                </td>
                <td className="p-3">{r.property_ref || "General"}</td>
                <td className="p-3 capitalize">{r.kind}</td>
                <td className="p-3">{new Date(r.created_at).toLocaleDateString("en-IN")}</td>
                <td className="p-3">
                  <Badge>{r.status}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length && <p className="p-6">No matching leads.</p>}
      </div>
    </AdminShell>
  );
}
