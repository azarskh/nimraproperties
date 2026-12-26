import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { CustomerReset } from "@/components/admin/CustomerReset";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { toast } from "sonner";
export const Route = createFileRoute("/admin/buyers")({ component: Buyers });
type Lead = Tables<"enquiries">;
function Buyers() {
  const [rows, set] = useState<Tables<"buyer_profiles">[]>([]),
    [leads, save] = useState<Lead[]>([]),
    [selected, select] = useState(""),
    [busy, wait] = useState(false),
    [loading, load] = useState(true);
  const [properties, index] = useState<Pick<Tables<"properties">, "id" | "title" | "ref_code">[]>(
    [],
  );
  useEffect(() => {
    void (async () => {
      const [buyers, items, list] = await Promise.all([
        supabase.from("buyer_profiles").select("*").order("created_at", { ascending: false }),
        supabase.from("enquiries").select("*").order("created_at", { ascending: false }),
        supabase.from("properties").select("id,title,ref_code"),
      ]);
      if (buyers.error || items.error || list.error) toast.error("Could not load buyer records.");
      set(buyers.data ?? []);
      save(items.data ?? []);
      index(list.data ?? []);
      load(false);
    })();
  }, []);
  const buyer = rows.find((b) => b.user_id === selected);
  const visible = selected ? leads.filter((l) => l.buyer_id === selected) : leads;
  return (
    <AdminShell>
      <h1 className="text-3xl font-semibold text-primary">Buyers</h1>
      {loading ? (
        <p>Loading buyers…</p>
      ) : buyer ? (
        <section className="my-6 space-y-3">
          <Button variant="outline" onClick={() => select("")}>
            All buyers
          </Button>
          <h2 className="text-xl font-semibold">{buyer.full_name}</h2>
          <p>
            {buyer.email} · {buyer.phone} · Unverified
          </p>
          <CustomerReset key={buyer.user_id} id={buyer.user_id} email={buyer.email} />
        </section>
      ) : (
        <div className="my-6 overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-secondary">
              <tr>
                {["Name", "Email", "Phone", "Enquiries"].map((h) => (
                  <th key={h} className="p-3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.user_id}
                  className="cursor-pointer border-t hover:bg-secondary/50"
                  onClick={() => select(r.user_id)}
                >
                  <td className="p-3">
                    <button className="font-medium underline" onClick={() => select(r.user_id)}>
                      {r.full_name}
                    </button>
                  </td>
                  <td className="p-3">{r.email}</td>
                  <td className="p-3">{r.phone}</td>
                  <td className="p-3">{leads.filter((l) => l.buyer_id === r.user_id).length}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="p-4">No registered buyers yet.</p>}
        </div>
      )}
      <h2 className="mb-4 text-xl font-semibold">
        {buyer ? "Enquiry history" : "Enquiries and interests · including guests"}
      </h2>
      {!loading && !visible.length && <p>No enquiries yet.</p>}
      {visible.map((l) => {
        const p = properties.find((x) => x.id === l.property_id);
        return (
          <form
            key={l.id}
            className="mb-4 grid gap-3 rounded-xl border bg-card p-5 md:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              wait(true);
              const data = new FormData(e.currentTarget);
              const result = await supabase
                .from("enquiries")
                .update({
                  notes: String(data.get("notes")).trim() || null,
                  status: String(data.get("status")),
                })
                .eq("id", l.id)
                .eq("updated_at", l.updated_at)
                .select()
                .single();
              wait(false);
              if (result.error) toast.error("Unable to update. Refresh to check for changes.");
              else {
                save((prev) => prev.map((x) => (x.id === l.id ? result.data : x)));
                toast.success("Follow-up saved.");
              }
            }}
          >
            <div className="space-y-2 break-words text-sm">
              <p className="text-muted-foreground">
                {l.ref_code} · {l.kind} · {new Date(l.created_at).toLocaleString()}
              </p>
              {p ? (
                <Link
                  className="font-semibold underline"
                  to="/admin/properties/$propertyId"
                  params={{ propertyId: p.id }}
                >
                  {l.property_ref || p.ref_code} · {p.title}
                </Link>
              ) : (
                <strong>{l.property_ref || "General enquiry"}</strong>
              )}
              <p>
                {l.name} · {l.buyer_id ? "Registered" : "Guest"}
              </p>
              <p>
                {l.phone} · {l.email}
              </p>
              <p>{l.message}</p>
            </div>
            <div className="space-y-3">
              <label>
                Status
                <select
                  name="status"
                  defaultValue={l.status}
                  className="ml-3 rounded-md border bg-background p-2 capitalize"
                >
                  {["new", "contacted", "qualified", "closed", "spam"].map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                Private follow-up notes
                <Textarea name="notes" defaultValue={l.notes ?? ""} maxLength={3000} />
              </label>
              <Button size="sm" disabled={busy}>
                Save follow-up
              </Button>
            </div>
          </form>
        );
      })}
    </AdminShell>
  );
}
