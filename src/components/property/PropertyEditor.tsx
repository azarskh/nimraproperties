import { VisitDistanceVerifier } from "@/components/admin/VisitDistanceVerifier";
import { WalkthroughPanel } from "@/components/property/WalkthroughPanel";
import { MapPicker } from "@/components/map/MapPicker";
import { areaError, readTerms, termsPayload } from "@/lib/listing-terms";
import { BuiltArea, ListingTerms } from "@/components/property/ListingTerms";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { BHK_OPTIONS, CATEGORIES, PURPOSES } from "@/lib/constants";
import { propertyDetailFieldCopy } from "@/lib/property-detail-field";
import { parsePhotoMetadata, propertyTypesFor, type PhotoCategory } from "@/lib/property-listing";
import { PhotoPreviewGrid } from "./PhotoPreviewGrid";
import { AmenitySelector } from "./AmenitySelector";

type Photo = { id: string; file?: File; category: PhotoCategory };
type Listing = Tables<"properties">;
export function PropertyEditor({
  listing: p,
  urls,
  close,
  saved,
  adminTools = false,
}: {
  listing: Listing;
  urls: { path: string; url: string }[];
  close: () => void;
  saved: () => void;
  adminTools?: boolean;
}) {
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(
    p.latitude != null && p.longitude != null ? { lat: p.latitude, lng: p.longitude } : null,
  );
  const [terms, setTerms] = useState(() => readTerms(p));
  const [purpose, setPurpose] = useState<string>(p.purpose);
  const [category, setCategory] = useState(p.category);
  const [amenities, setAmenities] = useState(p.amenities);
  const [busy, setBusy] = useState(false);
  const [videoBusy, setVideoBusy] = useState(false);
  const [distanceBusy, setDistanceBusy] = useState(false);
  const locked = busy || videoBusy || distanceBusy;
  const [photos, setPhotos] = useState<Photo[]>(() =>
    parsePhotoMetadata(p.photo_metadata, p.photos).map((x) => ({
      id: x.path,
      category: x.category,
    })),
  );
  const [previews, setPreviews] = useState<Record<string, string>>({});
  useEffect(() => {
    const local = Object.fromEntries(
      photos.flatMap((x) => (x.file ? [[x.id, URL.createObjectURL(x.file)]] : [])),
    );
    setPreviews(local);
    return () => Object.values(local).forEach((url) => URL.revokeObjectURL(url));
  }, [photos]);
  function add(files: File[], id?: string) {
    if (
      files.some((f) => !f.type.startsWith("image/") || f.size > 10485760 || !f.size) ||
      (!id && photos.length + files.length > 8)
    ) {
      toast.error("Choose up to 8 images, each no larger than 10 MB.");
      return;
    }
    setPhotos(
      id
        ? photos.map((x) => (x.id === id ? { ...x, file: files[0]! } : x))
        : [
            ...photos,
            ...files.map((file) => ({ id: crypto.randomUUID(), file, category: "Other" as const })),
          ],
    );
  }
  function move(id: string, to: number) {
    const next = [...photos],
      from = next.findIndex((x) => x.id === id);
    if (from < 0 || to < 0 || to >= next.length) return;
    next.splice(to, 0, next.splice(from, 1)[0]!);
    setPhotos(next);
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) return;
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? "").trim();
    const number = (key: string) => (value(key) ? Number(value(key)) : null);
    const invalid = areaError(terms, category, number("carpet"));
    if (invalid) return void toast.error(invalid);
    if (!value("title") || !value("locality") || !value("city"))
      return void toast.error("Enter a title, locality and city.");
    const uploaded: string[] = [],
      paths: string[] = [];
    const bucket = supabase.storage.from("property-photos");
    setBusy(true);
    let committed = false;
    try {
      for (const photo of photos) {
        if (!photo.file) {
          paths.push(photo.id);
          continue;
        }
        const path =
          "admin/" +
          crypto.randomUUID() +
          "." +
          photo.file.name
            .split(".")
            .pop()!
            .replace(/[^a-z0-9]/gi, "")
            .slice(-6);
        const { error } = await bucket.upload(path, photo.file, { upsert: false });
        if (error) throw error;
        uploaded.push(path);
        paths.push(path);
      }
      const { error } = await supabase
        .from("properties")
        .update({
          title: value("title"),
          description: value("description") || null,
          category,
          property_type: value("type"),
          bhk: value("layout") || null,
          purpose: value("purpose") as Listing["purpose"],
          price: Number(value("price")),
          negotiated_price: number("negotiated"),
          city: value("city"),
          locality: value("locality"),
          address: value("address") || null,
          latitude: pin?.lat ?? null,
          longitude: pin?.lng ?? null,
          carpet_area: number("carpet"),
          ...termsPayload(terms, category, purpose),
          amenities,
          photos: paths,
          photo_metadata: paths.map((path, position) => ({
            path,
            position,
            is_cover: position === 0,
            category: photos[position]!.category,
          })),
        })
        .eq("id", p.id)
        .eq("updated_at", p.updated_at)
        .is("deleted_at", null)
        .select("id")
        .single();
      if (error) throw error;
      committed = true;
      const removed = p.photos.filter((path) => !paths.includes(path));
      if (removed.length) {
        // Storage RLS rechecks references across applications and listings at deletion time.
        const result = await bucket.remove(removed);
        if (result.error || result.data?.length !== removed.length)
          toast.info(
            "Some files were retained because they are shared or cleanup was unavailable.",
          );
      }
      toast.success("Property updated.");
    } catch {
      if (!committed) {
        toast.error(
          "Save failed. Check your uploads and refresh if another admin changed this listing.",
        );
        if (uploaded.length) await bucket.remove(uploaded);
      } else toast.warning("Listing saved. Photo cleanup needs review.");
    } finally {
      setBusy(false);
      if (committed) saved();
    }
  }
  const same = category === p.category;
  const types = propertyTypesFor(category);
  const select = "block w-full h-10 rounded-md border bg-card px-2";
  return (
    <section className="mt-6 space-y-5 rounded-xl border bg-card p-5">
      <form id="property-editor-form" onSubmit={submit}>
        <h2 className="text-xl font-semibold">Edit property</h2>
        <p className="my-3 text-sm text-muted-foreground">
          {p.status === "published"
            ? "Saved changes will appear immediately on the public website."
            : "Saving keeps the current listing status."}
        </p>
        <fieldset disabled={locked} className="grid min-w-0 gap-4 text-sm sm:grid-cols-2">
          <h3 className="col-span-full border-b pb-2 text-base font-semibold text-primary">
            Property basics
          </h3>
          <label>
            Property title
            <Input name="title" required defaultValue={p.title} />
          </label>
          <label>
            Category
            <select
              className={select}
              value={category}
              onChange={(e) => setCategory(e.target.value as Listing["category"])}
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Property type
            <select
              className={select}
              key={category}
              name="type"
              defaultValue={same ? p.property_type : types[0]}
            >
              {[...new Set([...types, ...(same ? [p.property_type] : [])])].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label key={"layout" + category}>
            {propertyDetailFieldCopy(category).label}
            {category === "residential" ? (
              <select className={select} name="layout" defaultValue={same ? (p.bhk ?? "") : ""}>
                <option value="">Choose layout</option>
                {[...new Set([...BHK_OPTIONS, ...(same && p.bhk ? [p.bhk] : [])])].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            ) : (
              <Input name="layout" defaultValue={same ? (p.bhk ?? "") : ""} />
            )}
          </label>
          <label>
            Purpose
            <select
              className={select}
              name="purpose"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
            >
              {PURPOSES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <h3 className="col-span-full border-b pb-2 text-base font-semibold text-primary">
            Pricing and size
          </h3>
          {(
            [
              ["price", "Expected price (₹)", p.price],
              [
                "negotiated",
                "Negotiated price (₹) · excluded from public listing",
                p.negotiated_price,
              ],
              ["carpet", "Carpet area (sq ft)", p.carpet_area],
            ] as const
          )
            .filter(([name]) => name !== "carpet" || category !== "plot")
            .map(([name, label, initial]) => (
              <label key={name}>
                {label}
                <Input
                  type="number"
                  min="0"
                  step="any"
                  required={name === "price"}
                  name={name}
                  defaultValue={initial ?? ""}
                />
              </label>
            ))}
          {category !== "plot" && <BuiltArea value={terms} onChange={setTerms} />}
          <h3 className="col-span-full border-b pb-2 text-base font-semibold text-primary">
            Property location
          </h3>
          <section className="col-span-full space-y-2">
            <h3 className="text-sm font-semibold">Property map location</h3>
            <p className="text-sm text-muted-foreground">Buyers see an approximate pin.</p>
            <MapPicker value={pin} onChange={setPin} />
          </section>

          <label>
            City
            <Input name="city" required defaultValue={p.city} />
          </label>
          <label>
            Locality
            <Input name="locality" required defaultValue={p.locality} />
          </label>
          <label>
            Private address
            <Input name="address" defaultValue={p.address ?? ""} />
          </label>
          <h3 className="col-span-full border-b pb-2 text-base font-semibold text-primary">
            Specifications and availability
          </h3>
          <ListingTerms category={category} purpose={purpose} value={terms} onChange={setTerms} />
          <label className="sm:col-span-2">
            Description
            <Textarea name="description" rows={5} defaultValue={p.description ?? ""} />
          </label>
          <div className="space-y-3 sm:col-span-2">
            <h3 className="font-semibold">Amenities</h3>
            <AmenitySelector value={amenities} onChange={setAmenities} />
            <h3 className="border-b pb-2 text-base font-semibold text-primary">Property media</h3>
            <label className="block">
              Add photos (up to 8 total, 10 MB each)
              <Input
                type="file"
                multiple
                accept="image/*"
                onChange={(e) => {
                  add(Array.from(e.target.files ?? []));
                  e.target.value = "";
                }}
              />
            </label>
            <PhotoPreviewGrid
              photos={photos.map((x, i) => ({
                ...x,
                name: x.file?.name ?? "Photo " + (i + 1),
                src: x.file
                  ? (previews[x.id] ?? "")
                  : (urls.find((u) => u.path === x.id)?.url ?? ""),
              }))}
              onReplace={(id, file) => add([file], id)}
              onCover={(id) => move(id, 0)}
              onMove={(id, d) => move(id, photos.findIndex((x) => x.id === id) + d)}
              onRemove={(id) => setPhotos(photos.filter((x) => x.id !== id))}
              onCategoryChange={(id, category) =>
                setPhotos(photos.map((x) => (x.id === id ? { ...x, category } : x)))
              }
            />
          </div>
        </fieldset>
      </form>
      {adminTools && (
        <div className="space-y-4">
          <WalkthroughPanel property={p.id} admin onBusyChange={setVideoBusy} />
          <p className="text-xs text-muted-foreground">
            Video changes are saved separately when you choose Save video or confirm visibility.
            Cancel will not undo those saved changes.
          </p>
          <VisitDistanceVerifier propertyId={p.id} onBusyChange={setDistanceBusy} />
          <p className="text-xs text-muted-foreground">
            Distance changes are saved separately and Cancel will not undo them. Changing the
            property location invalidates the earlier verification.
          </p>
        </div>
      )}
      <div className="flex flex-wrap gap-2 border-t pt-4">
        <Button type="submit" form="property-editor-form" disabled={locked}>
          {busy ? "Saving." : "Save changes"}
        </Button>
        <Button type="button" variant="outline" disabled={locked} onClick={close}>
          Cancel
        </Button>
      </div>
    </section>
  );
}
