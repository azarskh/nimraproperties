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
  user_id: string;
  email: string;
  full_name: string;
  phone: string;
  listing_count: number;
  created_at: string;
};
function Sellers() {
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase.rpc("admin_sellers");
      if (error) toast.error("Could not load seller accounts.");
      setSellers(data ?? []);
      setLoading(false);
    })();
  }, []);
  return (
    <AdminShell>
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-gold">Accounts</p>
        <h1 className="mt-1 text-3xl font-semibold text-primary">Sellers</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Seller accounts and their property submissions.
        </p>
      </header>
      {loading ? (
        <p className="mt-8 text-sm text-muted-foreground">Loading sellers…</p>
      ) : sellers.length === 0 ? (
        <div className="mt-7 rounded-xl border border-dashed bg-card p-10 text-center">
          <Users className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">No seller accounts yet.</p>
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
                  <th className="px-4 py-3 font-medium">Account created</th>
                  <th className="px-4 py-3 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {sellers.map((seller) => (
                  <tr key={seller.user_id} className="transition-colors hover:bg-secondary/30">
                    <td className="px-4 py-4 font-medium">{seller.full_name || "Seller"}</td>
                    <td className="px-4 py-4">{seller.email}</td>
                    <td className="px-4 py-4">{seller.phone || "—"}</td>
                    <td className="px-4 py-4">
                      <Badge variant="secondary">
                        {seller.listing_count}{" "}
                        {seller.listing_count === 1 ? "property" : "properties"}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-muted-foreground">
                      {new Date(seller.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-4">
                      <Link
                        to="/admin/sellers/$sellerId"
                        params={{ sellerId: seller.user_id }}
                        className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        Open seller
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </AdminShell>
  );
}

