import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ImageOff, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { AdminShell } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export const Route = createFileRoute("/admin/properties/$propertyId")({
  head: () => ({ meta: [{ title: "Property details | Nimra Properties" }] }),
  component: PropertyDetail,
});

function PropertyDetail() {
  const { propertyId } = Route.useParams();
  const [property, setProperty] = useState<Tables<"properties"> | null>(null);
  const [photoUrls, setPhotoUrls] = useState<{ path: string; url: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("properties")
      .select("*")
      .eq("id", propertyId)
      .maybeSingle();
    if (error) toast.error("Could not load property details.");
    setProperty(data);
    if (data?.photos?.length) {
      const { data: signed, error: photoError } = await supabase.storage
        .from("property-photos")
        .createSignedUrls(data.photos, 3600);
      if (photoError) toast.error("Could not load property photos.");
      setPhotoUrls((signed ?? []).flatMap((photo) => photo.path && photo.signedUrl ? [{ path: photo.path, url: photo.signedUrl }] : []));
    } else {
      setPhotoUrls([]);
    }
    setLoading(false);
  }, [propertyId]);
  useEffect(() => {
    void load();
  }, [load]);
  async function setPublished(publish: boolean) {
    if (!property) return;
    setBusy(true);
    const { error } = await supabase
      .from("properties")
      .update({ status: publish ? "published" : "draft" })
      .eq("id", property.id);
    setBusy(false);
    if (error) {
      toast.error("Could not update listing status.");
      return;
    }
    toast.success(publish ? "Property is now live on the public portal." : "Property unpublished.");
    await load();
  }
  if (loading)
    return (
      <AdminShell>
        <p className="text-sm text-muted-foreground">Loading property…</p>
      </AdminShell>
    );
  if (!property)
    return (
      <AdminShell>
        <Link
          to="/admin/properties"
          className="inline-flex min-h-10 items-center text-sm text-primary"
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to properties
        </Link>
        <p className="mt-6">Property not found.</p>
      </AdminShell>
    );
  const fields: [string, string][] = [
    ["Category", property.category],
    ["Purpose", property.purpose],
    ["Property type", property.property_type],
    ["Price", `₹${Number(property.price).toLocaleString("en-IN")}`],
    ["Carpet area", property.carpet_area ? `${property.carpet_area} sq ft` : "Not provided"],
    ["Bedrooms / configuration", property.bhk || "Not provided"],
    ["Address", property.address || "Not provided"],
    ["Owner", property.owner_name || "Not provided"],
    ["Owner phone", property.owner_phone || "Not provided"],
    ["Owner email", property.owner_email || "Not provided"],
    ["Description", property.description || "Not provided"],
  ];
  return (
    <AdminShell>
      <Link
        to="/admin/properties"
        className="inline-flex min-h-10 items-center text-sm font-medium text-primary hover:underline"
      >
        <ArrowLeft className="mr-2 h-4 w-4" />
        All properties
      </Link>
      <header className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-gold">
            {property.ref_code || "Property"}
          </p>
          <h1 className="mt-1 text-3xl font-semibold text-primary">{property.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {property.locality}, {property.city} ·{" "}
            {property.source_type === "manual_entry" ? "Nimra managed" : "Seller submission"}
          </p>
        </div>
        <Badge variant={property.status === "published" ? "default" : "secondary"}>
          {property.status}
        </Badge>
      </header>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_300px]">
        <section className="space-y-6 rounded-xl border bg-card p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-primary">Property photos</h2>
            <span className="text-xs text-muted-foreground">{photoUrls.length} photos</span>
          </div>
          {photoUrls.length ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {photoUrls.map((photo, index) => (
                <a key={photo.path} href={photo.url} target="_blank" rel="noreferrer">
                  <img
                    src={photo.url}
                    alt={`${property.title}, photo ${index + 1}`}
                    className="aspect-[4/3] w-full rounded-lg object-cover"
                    loading="lazy"
                  />
                </a>
              ))}
            </div>
          ) : (
            <div className="grid min-h-28 place-items-center rounded-lg border border-dashed text-muted-foreground">
              <span className="flex items-center gap-2 text-sm">
                <ImageOff className="h-4 w-4" />
                No photos for this listing
              </span>
            </div>
          )}
          <dl className="grid gap-3 sm:grid-cols-2">
            {fields.map(([label, value]) => (
              <div key={label} className="rounded-lg bg-secondary/50 p-3">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 whitespace-pre-wrap break-words text-sm">
                  {value || "Not provided"}
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <aside className="h-fit rounded-xl border bg-card p-5">
          <h2 className="text-lg font-semibold text-primary">Listing actions</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {property.status === "published"
              ? "This property is visible on the public website."
              : "This property is saved as a draft and is not public yet."}
          </p>
          <div className="mt-4 grid gap-2">
            {property.status === "draft" ? (
              <Button disabled={busy} onClick={() => void setPublished(true)}>
                {busy && <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />}Publish property
              </Button>
            ) : property.status === "published" ? (
              <Button variant="outline" disabled={busy} onClick={() => void setPublished(false)}>
                Unpublish
              </Button>
            ) : null}
            {property.status === "published" && property.slug && (
              <Button asChild variant="outline">
                <Link to="/properties/$slug" params={{ slug: property.slug }}>
                  View public page
                </Link>
              </Button>
            )}
            {property.seller_contact_id && (
              <Button asChild variant="ghost">
                <Link
                  to="/admin/sellers/$sellerId"
                  params={{ sellerId: property.seller_contact_id }}
                >
                  View seller contact
                </Link>
              </Button>
            )}
            {property.application_id && (
              <Button asChild variant="ghost">
                <Link
                  to="/admin/applications/$applicationId"
                  params={{ applicationId: property.application_id }}
                >
                  View application
                </Link>
              </Button>
            )}
          </div>
        </aside>
      </div>
    </AdminShell>
  );
}
