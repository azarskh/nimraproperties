import { AdminContactActions } from "@/components/admin/AdminContactActions";
import { MapPicker } from "@/components/map/MapPicker";
import { areaError, readTerms, termsPayload } from "@/lib/listing-terms";
import { BuiltArea, ListingTerms } from "@/components/property/ListingTerms";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ImagePlus } from "lucide-react";
import { toast } from "sonner";
import { AdminShell } from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { BHK_OPTIONS } from "@/lib/constants";
import { propertyDetailFieldCopy } from "@/lib/property-detail-field";
import { propertyTypesFor, type PhotoCategory } from "@/lib/property-listing";
import { AmenitySelector } from "@/components/property/AmenitySelector";
import { PhotoPreviewGrid } from "@/components/property/PhotoPreviewGrid";
import type { Tables } from "@/integrations/supabase/types";

export const Route = createFileRoute("/admin/properties/new")({
  head: () => ({ meta: [{ title: "Add property | Nimra Properties" }] }),
  component: NewProperty,
});

function NewProperty() {
  const navigate = useNavigate();
  const [files, setFiles] = useState<{ id: string; file: File; category: PhotoCategory }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [terms, setTerms] = useState(() => readTerms());
  const [purpose, setPurpose] = useState("sell");
  const [category, setCategory] = useState("residential");
  const [contacts, setContacts] = useState<Tables<"seller_contacts">[]>([]);
  const [phone, setPhone] = useState("");
  const [contactSearch, setContactSearch] = useState("");
  const [contactsLoading, setContactsLoading] = useState(true);
  const [selectedContactId, setSelectedContactId] = useState("");
  const [photoPreviews, setPhotoPreviews] = useState<Record<string, string>>({});
  const [amenities, setAmenities] = useState<string[]>([]);
  const [propertyType, setPropertyType] = useState("Apartment");
  const detailField = propertyDetailFieldCopy(category);

  const contactQuery = contactSearch.trim().toLowerCase();
  const matchingContacts = contacts.filter((contact) =>
    [contact.full_name, contact.email, contact.phone].some((value) =>
      value?.toLowerCase().includes(contactQuery),
    ),
  );

  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase
        .from("seller_contacts")
        .select("*")
        .order("full_name", { ascending: true });
      if (error) toast.error("Could not load Owner contacts.");
      setContacts(data ?? []);
      setContactsLoading(false);
    })();
  }, []);

  useEffect(() => {
    const previews = Object.fromEntries(
      files.map(({ id, file }) => [id, URL.createObjectURL(file)]),
    );
    setPhotoPreviews(previews);
    return () => Object.values(previews).forEach((url) => URL.revokeObjectURL(url));
  }, [files]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const form = new FormData(e.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    const locality = String(form.get("locality") ?? "").trim();
    const selectedContact = contacts.find((contact) => contact.id === selectedContactId);
    const ownerName = selectedContact?.full_name ?? String(form.get("owner_name") ?? "").trim();
    const price = Number(form.get("price"));
    const invalid = areaError(terms, category, form.get("carpet_area"));
    if (invalid) return void toast.error(invalid);
    if (
      title.length < 3 ||
      locality.length < 2 ||
      ownerName.length < 2 ||
      !Number.isFinite(price) ||
      price < 0
    ) {
      setError("Add a title, locality, Owner name, and valid price.");
      return;
    }
    setBusy(true);
    const photos: string[] = [];
    let createdContactId: string | null = null;
    try {
      let sellerContactId = selectedContact?.id ?? null;
      const ownerPhone = selectedContact?.phone ?? String(form.get("owner_phone") ?? "").trim();
      const ownerEmail = selectedContact?.email ?? String(form.get("owner_email") ?? "").trim();
      const ownerAddress =
        selectedContact?.address ?? String(form.get("owner_address") ?? "").trim();
      if (!sellerContactId) {
        const { data: contact, error: contactError } = await supabase
          .from("seller_contacts")
          .insert({
            full_name: ownerName,
            phone: ownerPhone || null,
            email: ownerEmail || null,
            address: ownerAddress || null,
          })
          .select("id")
          .single();
        if (contactError) throw contactError;
        sellerContactId = contact.id;
        createdContactId = contact.id;
      }
      for (const { file } of files) {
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
          latitude: pin?.lat ?? null,
          longitude: pin?.lng ?? null,
          city: "Pune",
          price,
          ...termsPayload(terms, category, purpose),
          negotiated_price: form.get("negotiated") ? Number(form.get("negotiated")) : null,
          description: String(form.get("description") ?? "").trim() || null,
          bhk: String(form.get("bhk") ?? "").trim() || null,
          carpet_area: form.get("carpet_area") ? Number(form.get("carpet_area")) : null,
          address: String(form.get("address") ?? "").trim() || null,
          photos,
          photo_metadata: photos.map((path, position) => ({
            path,
            category: files[position]?.category ?? "Other",
            position,
            is_cover: position === 0,
          })),
          amenities,
          owner_name: ownerName,
          owner_phone: ownerPhone || null,
          owner_email: ownerEmail || null,
          seller_contact_id: sellerContactId,
          seller_user_id: selectedContact?.auth_user_id ?? null,
          status: "draft",
          source_type: "manual_entry",
        })
        .select("id")
        .single();
      if (insertError) throw insertError;
      if (!property) throw new Error("Property was saved, but its record could not be opened.");
      createdContactId = null;
      toast.success("Property saved as a draft.");
      await navigate({
        to: "/admin/properties/$propertyId",
        params: { propertyId: property.id },
        hash: "owner-review",
      });
    } catch (e) {
      if (photos.length) await supabase.storage.from("property-photos").remove(photos);
      if (createdContactId)
        await supabase.from("seller_contacts").delete().eq("id", createdContactId);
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
          Capture the property basics and link its Owner. Add the asking price, photos and other
          details when available.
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
            onChange={(event) => {
              const nextCategory = event.target.value;
              setCategory(nextCategory);
              setPropertyType(propertyTypesFor(nextCategory)[0] ?? "");
            }}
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
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            name="purpose"
            className="h-10 rounded-md border bg-card px-3 text-sm"
          >
            <option value="sell">For Sale</option>
            <option value="rent">For Rent</option>
            <option value="lease">For Lease</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="property_type">Property type</Label>
          <select
            id="property_type"
            name="property_type"
            className="h-10 rounded-md border bg-card px-3 text-sm"
            value={propertyType}
            onChange={(event) => setPropertyType(event.target.value)}
          >
            {propertyTypesFor(category).map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="locality">Locality *</Label>
          <Input id="locality" name="locality" required minLength={2} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="price">Expected price (₹)</Label>
          <Input
            id="price"
            name="price"
            type="number"
            min="1"
            placeholder="Add an asking price before publishing"
          />
        </div>
        <div className="space-y-1 md:col-span-2">
          <h2 className="text-lg font-semibold text-primary">Owner details</h2>
          <p className="text-sm text-muted-foreground">
            Choose an existing contact or add one. This private record is for the Nimra team; it
            does not create a Owner account.
          </p>
        </div>
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="owner-contact-search">Find an existing Owner</Label>
          <Input
            id="owner-contact-search"
            value={contactSearch}
            placeholder="Search by name, phone or email"
            onChange={(event) => setContactSearch(event.target.value)}
          />
          {contactQuery && !contactsLoading && matchingContacts.length === 0 && (
            <p className="text-sm text-muted-foreground">No existing contacts match this search.</p>
          )}
          <Label htmlFor="seller_contact">Owner contact</Label>
          <select
            id="seller_contact"
            value={selectedContactId}
            onChange={(event) => setSelectedContactId(event.target.value)}
            disabled={contactsLoading}
            className="h-10 w-full rounded-md border bg-card px-3 text-sm"
          >
            <option value="">Create a new Owner contact</option>
            {contacts
              .filter(
                (contact) => contact.id === selectedContactId || matchingContacts.includes(contact),
              )
              .map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {contact.full_name}
                  {contact.email ? ` · ${contact.email}` : ""}
                  {contact.phone ? ` · ${contact.phone}` : ""}
                </option>
              ))}
          </select>
        </div>
        {selectedContactId ? (
          <div className="rounded-lg border bg-secondary/40 p-4 text-sm md:col-span-2">
            <p className="font-medium">
              {contacts.find((contact) => contact.id === selectedContactId)?.full_name}
            </p>
            <p className="mt-1 text-muted-foreground">
              {[
                contacts.find((contact) => contact.id === selectedContactId)?.phone,
                contacts.find((contact) => contact.id === selectedContactId)?.email,
              ]
                .filter(Boolean)
                .join(" · ") || "No phone or email saved"}
            </p>
            {contacts.find((contact) => contact.id === selectedContactId)?.address && (
              <p className="mt-1 text-muted-foreground">
                {contacts.find((contact) => contact.id === selectedContactId)?.address}
              </p>
            )}
          </div>
        ) : (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="owner_name">Owner name *</Label>
              <Input id="owner_name" name="owner_name" required minLength={2} maxLength={100} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="owner_phone">Owner phone</Label>
              <Input
                id="owner_phone"
                name="owner_phone"
                type="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="owner_email">Owner email</Label>
              <Input id="owner_email" name="owner_email" type="email" />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="owner_address">Owner address (private)</Label>
              <Input id="owner_address" name="owner_address" autoComplete="street-address" />
            </div>
          </>
        )}
        <div className="col-span-full">
          <AdminContactActions
            phone={
              selectedContactId
                ? contacts.find((contact) => contact.id === selectedContactId)?.phone
                : phone
            }
            path="/list-property"
            showNumber={false}
            message="Hello from Nimra Properties. We are preparing your property listing and will send your private draft for review."
          />
        </div>
        <details className="col-span-full rounded-lg border p-4">
          <summary className="cursor-pointer font-semibold text-primary">
            Property details, location and photos
          </summary>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="bhk">{detailField.label}</Label>
              {category === "residential" ? (
                <select
                  id="bhk"
                  name="bhk"
                  className="h-10 w-full rounded-md border bg-card px-3 text-sm"
                >
                  <option value="">Select configuration</option>
                  {BHK_OPTIONS.filter(
                    (option) => option !== "Not applicable" && option !== "5+ BHK",
                  ).map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
              ) : (
                <Input id="bhk" name="bhk" placeholder={detailField.placeholder} />
              )}
            </div>
            {category !== "plot" && (
              <div className="space-y-1.5">
                <Label htmlFor="carpet_area">Carpet area (sq ft)</Label>
                <Input id="carpet_area" step="any" name="carpet_area" type="number" min="0" />
              </div>
            )}
            {category !== "plot" && <BuiltArea value={terms} onChange={setTerms} />}
            <label>
              Negotiated price (₹) · Admin only
              <Input type="number" min="0" name="negotiated" />
            </label>
            <section className="col-span-full space-y-2">
              <h3 className="text-sm font-semibold">Property map location</h3>
              <p className="text-sm text-muted-foreground">Buyers see an approximate pin.</p>
              <MapPicker value={pin} onChange={setPin} />
            </section>
            <ListingTerms category={category} purpose={purpose} value={terms} onChange={setTerms} />
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="address">Address</Label>
              <Input id="address" name="address" />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="description">Description</Label>
              <Textarea id="description" name="description" rows={4} maxLength={4000} />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label>Amenities</Label>
              <p className="text-xs text-muted-foreground">
                Select every facility available at this property.
              </p>
              <AmenitySelector value={amenities} onChange={setAmenities} />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="photos">Property photos (up to 8, 10 MB each)</Label>
              <Input
                id="photos"
                className="peer sr-only"
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => {
                  const selected = Array.from(e.target.files ?? []);
                  if (
                    files.length + selected.length > 8 ||
                    selected.some((f) => !f.type.startsWith("image/") || f.size > 10 * 1024 * 1024)
                  ) {
                    toast.error("Choose up to 8 images, each no larger than 10 MB.");
                  } else {
                    setFiles((current) => [
                      ...current,
                      ...selected.map((file) => ({
                        id: crypto.randomUUID(),
                        file,
                        category: "Other" as const,
                      })),
                    ]);
                  }
                  e.target.value = "";
                }}
              />
              <label
                htmlFor="photos"
                className="flex min-h-20 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed bg-background px-4 py-5 text-sm text-muted-foreground hover:border-primary hover:text-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
              >
                <ImagePlus className="h-5 w-5" aria-hidden="true" /> Choose photos
              </label>
              <p className="text-xs text-muted-foreground">
                {files.length
                  ? `${files.length} of 8 photos selected. Images upload when you save the draft.`
                  : "Images are stored in the existing Supabase property photo bucket when you save."}
              </p>
              <PhotoPreviewGrid
                photos={files.map((photo) => ({
                  id: photo.id,
                  name: photo.file.name,
                  src: photoPreviews[photo.id] ?? "",
                  category: photo.category,
                }))}
                onCategoryChange={(id, category) =>
                  setFiles((current) =>
                    current.map((photo) => (photo.id === id ? { ...photo, category } : photo)),
                  )
                }
                onRemove={(id) => setFiles((current) => current.filter((photo) => photo.id !== id))}
              />
            </div>
          </div>
        </details>
        {error && (
          <p
            role="alert"
            className="rounded-lg bg-destructive/5 p-3 text-sm text-destructive md:col-span-2"
          >
            {error}
          </p>
        )}
        <p className="text-sm text-muted-foreground md:col-span-2">
          Save this draft first. On the saved property, prepare a private Owner review link to share
          these details, not a new blank form.
        </p>
        <Button type="submit" disabled={busy} className="md:col-span-2">
          {busy ? "Saving property…" : "Save as draft"}
        </Button>
      </form>
    </AdminShell>
  );
}
