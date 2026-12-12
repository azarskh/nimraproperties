import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AdminShell } from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { PROPERTY_TYPES } from "@/lib/constants";
import { propertyDetailFieldCopy } from "@/lib/property-detail-field";

export const Route = createFileRoute("/admin/properties/new")({
  head: () => ({ meta: [{ title: "Add property | Nimra Properties" }] }),
  component: NewProperty,
});

function NewProperty() {
  const navigate = useNavigate();
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [category, setCategory] = useState("residential");
  const detailField = propertyDetailFieldCopy(category);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const form = new FormData(e.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    const locality = String(form.get("locality") ?? "").trim();
    const price = Number(form.get("price"));
    if (title.length < 3 || locality.length < 2 || !Number.isFinite(price) || price < 0) {
      setError("Add a title, locality and valid price.");
      return;
    }
    setBusy(true);
    const photos: string[] = [];
    try {
      for (const file of files) {
        const path = `admin/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
        const { error: uploadError } = await supabase.storage
          .from("property-photos")
          .upload(path, file, { contentType: file.type });
        if (uploadError) throw uploadError;
        photos.push(path);
      }
      const slugBase =
        title
          .toLowerCase()
          .normalize("NFKD")
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 80) || "property";
      const { data: property, error: insertError } = await supabase
        .from("properties")
        .insert({
          title,
          slug: `${slugBase}-${crypto.randomUUID().slice(0, 8)}`,
          category: String(form.get("category") ?? "residential") as
            "residential" | "commercial" | "plot",
          purpose: String(form.get("purpose") ?? "sell") as "sell" | "rent" | "lease",
          property_type: String(form.get("property_type") ?? "Apartment"),
          locality,
          city: "Pune",
          price,
          description: String(form.get("description") ?? "").trim() || null,
          bhk: String(form.get("bhk") ?? "").trim() || null,
          carpet_area: form.get("carpet_area") ? Number(form.get("carpet_area")) : null,
          address: String(form.get("address") ?? "").trim() || null,
          photos,
          owner_name: String(form.get("owner_name") ?? "").trim() || "Nimra Properties",
          owner_phone: String(form.get("owner_phone") ?? "").trim() || null,
          owner_email: String(form.get("owner_email") ?? "").trim() || null,
          status: "draft",
          source_type: "manual_entry",
        })
        .select("id")
        .single();
      if (insertError) throw insertError;
      if (!property) throw new Error("Property was saved, but its record could not be opened.");
      toast.success("Property saved as a draft.");
      await navigate({ to: "/admin/properties/$propertyId", params: { propertyId: property.id } });
    } catch (e) {
      if (photos.length) await supabase.storage.from("property-photos").remove(photos);
      const message = e instanceof Error ? e.message : "Could not save property.";
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminShell>
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-gold">Manual entry</p>
        <h1 className="mt-1 text-3xl font-semibold text-primary">Add a property</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          New listings are saved as drafts. Publishing is a separate admin action.
        </p>
      </div>
      <form
        onSubmit={submit}
        className="mt-6 grid gap-4 rounded-xl border bg-card p-5 md:grid-cols-2 md:p-7"
      >
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="title">Title *</Label>
          <Input id="title" name="title" required minLength={3} maxLength={120} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="category">Category</Label>
          <select
            id="category"
            name="category"
            className="h-10 rounded-md border bg-card px-3 text-sm"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="residential">Residential</option>
            <option value="commercial">Commercial</option>
            <option value="plot">Plot / Land</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="purpose">Purpose</Label>
          <select
            id="purpose"
            name="purpose"
            className="h-10 rounded-md border bg-card px-3 text-sm"
          >
            <option value="sell">Sell</option>
            <option value="rent">Rent</option>
            <option value="lease">Lease</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="property_type">Property type</Label>
          <select
            id="property_type"
            name="property_type"
            className="h-10 rounded-md border bg-card px-3 text-sm"
          >
            {PROPERTY_TYPES.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="locality">Locality *</Label>
          <Input id="locality" name="locality" required minLength={2} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="price">Price (₹) *</Label>
          <Input id="price" name="price" type="number" required min="0" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bhk">{detailField.label}</Label>
          <Input id="bhk" name="bhk" placeholder={detailField.placeholder} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="carpet_area">Carpet area (sq ft)</Label>
          <Input id="carpet_area" name="carpet_area" type="number" min="0" />
        </div>
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="address">Address</Label>
          <Input id="address" name="address" />
        </div>
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="description">Description</Label>
          <Textarea id="description" name="description" rows={4} maxLength={4000} />
        </div>
        <h2 className="text-lg font-semibold text-primary md:col-span-2">
          Owner / seller record (optional)
        </h2>
        <div className="space-y-1.5">
          <Label htmlFor="owner_name">Owner name</Label>
          <Input id="owner_name" name="owner_name" placeholder="Defaults to Nimra Properties" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="owner_phone">Owner phone</Label>
          <Input id="owner_phone" name="owner_phone" inputMode="tel" />
        </div>
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="owner_email">Owner email</Label>
          <Input id="owner_email" name="owner_email" type="email" />
        </div>
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="photos">Photos (up to 8, 10 MB each)</Label>
          <Input
            id="photos"
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => {
              const selected = Array.from(e.target.files ?? []);
              if (
                selected.length > 8 ||
                selected.some((f) => !f.type.startsWith("image/") || f.size > 10 * 1024 * 1024)
              ) {
                toast.error("Choose up to 8 images, each no larger than 10 MB.");
                e.target.value = "";
                return;
              }
              setFiles(selected);
            }}
          />
          <p className="text-xs text-muted-foreground">
            {files.length
              ? `${files.length} image${files.length === 1 ? "" : "s"} selected`
              : "Images are stored in the existing Supabase property photo bucket."}
          </p>
        </div>
        {error && (
          <p
            role="alert"
            className="rounded-lg bg-destructive/5 p-3 text-sm text-destructive md:col-span-2"
          >
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy} className="md:col-span-2">
          {busy ? "Saving property…" : "Save as draft"}
        </Button>
      </form>
    </AdminShell>
  );
}

