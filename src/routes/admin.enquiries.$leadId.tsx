import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
export const Route = createFileRoute("/admin/enquiries/$leadId")({ component: LeadDetail });
function LeadDetail() {
  const { leadId } = Route.useParams();
  const [lead, set] = useState<Tables<"enquiries"> | null>(null);
  useEffect(() => {
    void supabase
      .from("enquiries")
      .select("*")
      .eq("id", leadId)
      .maybeSingle()
      .then(({ data }) => set(data));
  }, [leadId]);
  return (
    <AdminShell>
      <Link to="/admin/enquiries" className="text-primary underline">
        All leads
      </Link>
      {lead ? (
        <>
          <h1 className="mt-4 text-3xl font-semibold text-primary">
            {lead.ref_code} · {lead.name}
          </h1>
          <p className="mt-2">
            {lead.buyer_id ? "Registered buyer" : "Guest"} · {lead.kind} · {lead.status}
          </p>
          <section className="mt-6 rounded-xl border bg-card p-5">
            <h2 className="font-semibold">Contact and property</h2>
            <p>
              {lead.email} · {lead.phone}
            </p>
            <p>Property {lead.property_ref || "General enquiry"}</p>
            <p className="mt-4 whitespace-pre-wrap">{lead.message}</p>
          </section>
          <form
            className="mt-6 space-y-3 rounded-xl border bg-card p-5"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const { error } = await supabase
                .from("enquiries")
                .update({ status: String(f.get("status")), notes: String(f.get("notes")) })
                .eq("id", lead.id)
                .eq("updated_at", lead.updated_at);
              if (error) toast.error("Refresh and try again");
              else toast.success("Follow-up saved");
            }}
          >
            <label className="block">
              Follow-up status
              <select
                name="status"
                defaultValue={lead.status}
                className="ml-3 h-10 rounded-md border bg-background px-3 pr-10"
              >
                {["new", "contacted", "qualified", "closed", "spam"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label className="block">
              Private notes
              <Textarea name="notes" defaultValue={lead.notes ?? ""} />
            </label>
            <Button>Save follow-up</Button>
          </form>
        </>
      ) : (
        <p className="mt-6">Loading lead…</p>
      )}
    </AdminShell>
  );
}
