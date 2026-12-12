import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, ImageOff } from "lucide-react";
import { toast } from "sonner";
import { AdminShell } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export const Route = createFileRoute("/admin/properties")({
  head: () => ({ meta: [{ title: "Manage properties | Nimra Properties" }] }),
  component: AdminProperties,
});

function AdminProperties() {
  const [properties, setProperties] = useState<Tables<"properties">[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  async function load() {
    const { data, error } = await supabase
      .from("properties")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) toast.error("Could not load properties.");
    setProperties(data ?? []);
    setLoading(false);
  }
  useEffect(() => {
    void load();
  }, []);
  async function setPublished(property: Tables<"properties">, publish: boolean) {
    setBusy(property.id);
    const { error } = await supabase
      .from("properties")
      .update({ status: publish ? "published" : "draft" })
      .eq("id", property.id);
    setBusy(null);
    if (error) {
      toast.error("Could not update listing status.");
      return;
    }
    toast.success(publish ? "Property is now live on the public portal." : "Property unpublished.");
    await load();
  }
  return (
    <AdminShell>
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-gold">Listings</p>
          <h1 className="mt-1 text-3xl font-semibold text-primary">Properties</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Seller submissions and properties managed by Nimra Properties.
          </p>
        </div>
        <Button asChild>
          <Link to="/admin/properties/new">
            Add property <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </Button>
      </div>
      {loading ? (
        <p className="mt-8 text-sm text-muted-foreground">Loading properties…</p>
      ) : properties.length === 0 ? (
        <div className="mt-7 rounded-xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">
          No properties yet.
        </div>
      ) : (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {properties.map((p) => (
            <article key={p.id} className="overflow-hidden rounded-xl border bg-card">
              {p.photos?.[0] ? (
                <img
                  src={
                    supabase.storage.from("property-photos").getPublicUrl(p.photos[0]).data
                      .publicUrl
                  }
                  alt={p.title}
                  className="aspect-[16/8] w-full object-cover"
                />
              ) : (
                <div className="grid aspect-[16/8] place-items-center bg-secondary text-muted-foreground">
                  <ImageOff className="h-7 w-7" />
                </div>
              )}
              <div className="p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-primary">{p.title}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {p.locality}, {p.city} · {p.purpose}
                    </p>
                  </div>
                  <Badge variant={p.status === "published" ? "default" : "secondary"}>
                    {p.status}
                  </Badge>
                </div>
                <p className="mt-2 text-sm">₹{Number(p.price).toLocaleString("en-IN")}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {p.source_type === "manual_entry" ? "Nimra-managed" : "Seller listing"} ·{" "}
                  {p.ref_code}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {p.status === "draft" ? (
                    <Button
                      size="sm"
                      disabled={busy === p.id}
                      onClick={() => void setPublished(p, true)}
                    >
                      Publish
                    </Button>
                  ) : p.status === "published" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy === p.id}
                      onClick={() => void setPublished(p, false)}
                    >
                      Unpublish
                    </Button>
                  ) : null}
                  {p.status === "published" && (
                    <Button size="sm" variant="outline" asChild>
                      <Link to="/properties/$slug" params={{ slug: p.slug }}>
                        View public page
                      </Link>
                    </Button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </AdminShell>
  );
}

