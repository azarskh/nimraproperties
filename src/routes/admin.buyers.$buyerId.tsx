import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { CustomerReset } from "@/components/admin/CustomerReset";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
export const Route = createFileRoute("/admin/buyers/$buyerId")({ component: Buyer });
function Buyer() {
  const { buyerId } = Route.useParams(),
    [profile, set] = useState<Tables<"buyer_profiles"> | null>(null),
    [leads, record] = useState<Tables<"enquiries">[]>([]);
  useEffect(() => {
    void (async () => {
      const [p, l] = await Promise.all([
        supabase.from("buyer_profiles").select("*").eq("user_id", buyerId).maybeSingle(),
        supabase
          .from("enquiries")
          .select("*")
          .eq("buyer_id", buyerId)
          .order("created_at", { ascending: false }),
      ]);
      set(p.data);
      record(l.data ?? []);
    })();
  }, [buyerId]);
  return (
    <AdminShell>
      <Link to="/admin/buyers" className="text-primary underline">
        All buyers
      </Link>
      {profile ? (
        <>
          <h1 className="mt-4 text-3xl font-semibold text-primary">{profile.full_name}</h1>
          <p className="mt-2">
            {profile.email} · {profile.phone}
          </p>
          <section className="mt-6 rounded-xl border bg-card p-5">
            <h2 className="font-semibold">Account access</h2>
            <CustomerReset id={buyerId} email={profile.email} />
          </section>
          <section className="mt-6 rounded-xl border bg-card p-5">
            <h2 className="font-semibold">Enquiries & Interests</h2>
            {leads.map((l) => (
              <Link
                key={l.id}
                to="/admin/enquiries/$leadId"
                params={{ leadId: l.id }}
                className="mt-3 block text-primary underline"
              >
                {l.ref_code} · {l.property_ref} · {l.status}
              </Link>
            ))}
            {!leads.length && <p>No enquiries recorded.</p>}
          </section>
        </>
      ) : (
        <p className="mt-6">Loading buyer…</p>
      )}
    </AdminShell>
  );
}
