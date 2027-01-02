import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { StatusBadge } from "@/components/ui/status-badge";
import { AdminContactActions } from "@/components/admin/AdminContactActions";
export const Route = createFileRoute("/admin/enquiries/$leadId")({ component: LeadDetail });
function LeadDetail() {
  const { leadId } = Route.useParams();
  const [lead, set] = useState<Tables<"enquiries"> | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void supabase
      .from("enquiries")
      .select("*")
      .eq("id", leadId)
      .maybeSingle()
      .then(({ data, error }) => {
        set(data);
        setFailed(!!error);
        setLoading(false);
      });
  }, [leadId]);
  return (
    <AdminShell>
      <Link to="/admin/enquiries" className="text-primary underline">
        Contact messages & history
      </Link>
      {lead ? (
        <>
          <h1 className="mt-4 text-3xl font-semibold text-primary">
            {lead.ref_code} · {lead.name}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{lead.buyer_id ? "Registered Seeker" : "Guest contact"}</span>
            <span>· {lead.kind === "interest" ? "Interest" : "Enquiry"}</span>
            <span>
              · Received{" "}
              {new Date(lead.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
            </span>
            <StatusBadge status={lead.status} />
          </div>
          <section className="mt-6 rounded-xl border bg-card p-5">
            <h2 className="font-semibold text-primary">Enquiry details</h2>
            <p>
              {lead.email} · {lead.phone}
            </p>
            <p>Property {lead.property_ref || "General enquiry"}</p>
            {!lead.property_id && !lead.property_ref && lead.kind !== "interest" && <div className="mt-3">
              <AdminContactActions
                phone={lead.phone}
                showNumber={false}
                path="/property-help"
                message={`Hello ${lead.name}, Nimra Properties received your ${lead.kind} (${lead.ref_code}). We will be happy to help.`}
              />
            </div>}
            <p className="mt-4 whitespace-pre-wrap">{lead.message}</p>
          </section>
          {lead.property_id || lead.property_ref || lead.kind === "interest" ? <section className="mt-6 rounded-xl border bg-card p-5"><h2 className="font-semibold text-primary">Past follow-up (read only)</h2><p className="mt-2 text-sm whitespace-pre-wrap">{lead.notes || "No notes recorded."}</p></section> : <form
            className="mt-6 space-y-3 rounded-xl border bg-card p-5"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              const f = new FormData(e.currentTarget);
              setBusy(true);
              const { data, error } = await supabase
                .from("enquiries")
                .update({ status: String(f.get("status")), notes: String(f.get("notes")) })
                .eq("id", lead.id)
                .eq("updated_at", lead.updated_at)
                .select()
                .maybeSingle();
              setBusy(false);
              if (error || !data) toast.error("This lead changed. Refresh and try again.");
              else {
                set(data);
                toast.success("Follow-up saved");
              }
            }}
          >
            <h2 className="font-semibold text-primary">Follow-up</h2>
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
            <Button disabled={busy}>{busy ? "Saving…" : "Save follow-up"}</Button>
          </form>}
        </>
      ) : (
        <p className="mt-6" role={failed ? "alert" : undefined}>
          {loading ? "Loading lead…" : failed ? "Could not load this lead." : "Lead not found."}
        </p>
      )}
    </AdminShell>
  );
}
