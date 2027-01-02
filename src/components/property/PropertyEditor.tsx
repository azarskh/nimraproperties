import { OwnerIntakeProgress } from "./OwnerIntakeProgress";
import { ownerIntakeSteps } from "@/lib/owner-intake";
import { ListingTypeChoice, type ListingChoice } from "./ListingTypeChoice";
import { LocalityInput } from "./LocalityInput";
import {
  OwnerDocumentation,
  PrivateLocationFields,
} from "@/components/property/OwnerDocumentation";
import { VisitDistanceVerifier } from "@/components/admin/VisitDistanceVerifier";
import { WalkthroughPanel } from "@/components/property/WalkthroughPanel";
import { MapPicker } from "@/components/map/MapPicker";
import { areaError, readTerms, termsPayload } from "@/lib/listing-terms";
import { BuiltArea, ListingTerms } from "@/components/property/ListingTerms";
import { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { PURPOSES } from "@/lib/constants";
import { parsePhotoMetadata, type PhotoCategory } from "@/lib/property-listing";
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
  const [step, setStep] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  function validate(index: number) {
    const fields = formRef.current?.querySelectorAll<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >(
      `[data-edit-step="${index}"] input, [data-edit-step="${index}"] select, [data-edit-step="${index}"] textarea`,
    );
    const invalid = Array.from(fields ?? []).find((field) => !field.checkValidity());
    if (!invalid) return true;
    setStep(index);
    requestAnimationFrame(() => invalid.reportValidity());
    return false;
  }

  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(
    p.latitude != null && p.longitude != null ? { lat: p.latitude, lng: p.longitude } : null,
  );
  const [terms, setTerms] = useState(() => readTerms(p));
  const [purpose, setPurpose] = useState<string>(p.purpose);
  const [choice, setChoice] = useState<ListingChoice>({
    category: p.category as ListingChoice["category"],
    property_type: p.property_type,
    bhk: p.bhk ?? "",
  });
  const { category } = choice;
  const [city, setCity] = useState(p.city);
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
    if (step < 5) {
      if (validate(step)) setStep(step + 1);
      return;
    }
    for (let index = 0; index < 5; index++) if (!validate(index)) return;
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
          property_type: choice.property_type,
          bhk: choice.bhk || null,
          purpose: value("purpose") as Listing["purpose"],
          price: Number(value("price")),
          negotiated_price: number("negotiated"),
          city: value("city"),
          project_name: value("project_name") || null,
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
  const select = "block w-full h-10 rounded-md border bg-card px-2";
  return (
    <section className="mt-6 space-y-5 rounded-xl border bg-card p-5">
      <form id="property-editor-form" noValidate ref={formRef} onSubmit={submit}>
        <h2 className="text-xl font-semibold">Edit property</h2>
        <p className="my-3 text-sm text-muted-foreground">
          {p.status === "published"
            ? "Saved changes will appear immediately on the public website."
            : "Saving keeps the current listing status."}
        </p>
        <OwnerIntakeProgress step={step} onBack={setStep} />
        <h3 className="my-3 text-section-title">{ownerIntakeSteps[step]}</h3>
        <div hidden={step !== 0}>
          <fieldset
            data-edit-step="0"
            disabled={locked}
            className="grid min-w-0 gap-4 text-sm sm:grid-cols-2"
          >
            {" "}
            <label>
              Property title
              <Input name="title" required defaultValue={p.title} />
            </label>
            <ListingTypeChoice value={choice} onChange={setChoice} />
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
            <section className="col-span-full space-y-2">
              <h3 className="text-sm font-semibold">Property map location</h3>
              <p className="text-sm text-muted-foreground">Buyers see an approximate pin.</p>
              <MapPicker value={pin} onChange={setPin} />
              {terms.values["latitude"] && terms.values["longitude"] && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setPin({
                      lat: Number(terms.values["latitude"]),
                      lng: Number(terms.values["longitude"]),
                    });
                  }}
                >
                  Use Owner’s submitted pin
                </Button>
              )}
            </section>
            <label>
              City
              <Input
                name="city"
                required
                value={city}
                onChange={(event) => setCity(event.target.value)}
              />
            </label>
            <label>
              Locality
              <LocalityInput name="locality" city={city} required defaultValue={p.locality} />
            </label>
            <label>
              Society or building name (optional)
              <Input name="project_name" defaultValue={p.project_name ?? ""} maxLength={120} />
            </label>
            <label>
              Private address
              <Input name="address" defaultValue={p.address ?? ""} />
            </label>
            <PrivateLocationFields showMap={false} value={terms} onChange={setTerms} />
          </fieldset>
        </div>
        <div hidden={step !== 1}>
          <fieldset
            data-edit-step="1"
            disabled={locked}
            className="grid min-w-0 gap-4 text-sm sm:grid-cols-2"
          >
            {category !== "plot" && (
              <label>
                Carpet area (sq ft)
                <Input
                  name="carpet"
                  type="number"
                  min="0"
                  step="any"
                  defaultValue={p.carpet_area ?? ""}
                />
              </label>
            )}
            {category !== "plot" && <BuiltArea value={terms} onChange={setTerms} />}
            <ListingTerms
              part="specifications"
              category={category}
              purpose={purpose}
              value={terms}
              onChange={setTerms}
            />
            <AmenitySelector value={amenities} onChange={setAmenities} />
          </fieldset>
        </div>
        <div hidden={step !== 2}>
          <fieldset
            data-edit-step="2"
            disabled={locked}
            className="grid min-w-0 gap-4 text-sm sm:grid-cols-2"
          >
            {" "}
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
              .filter(([name]) => name !== "carpet")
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
            <ListingTerms
              part="pricing"
              category={category}
              purpose={purpose}
              value={terms}
              onChange={setTerms}
            />
          </fieldset>
        </div>
        <div hidden={step !== 3}>
          <fieldset
            data-edit-step="3"
            disabled={locked}
            className="grid min-w-0 gap-4 text-sm sm:grid-cols-2"
          >
            {" "}
            <label className="sm:col-span-2">
              Description
              <Textarea name="description" rows={5} defaultValue={p.description ?? ""} />
            </label>
            <div className="space-y-3 sm:col-span-2">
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
        </div>
        <div hidden={step !== 4}>
          <fieldset
            data-edit-step="4"
            disabled={locked}
            className="grid min-w-0 gap-4 text-sm sm:grid-cols-2"
          >
            {" "}
            <OwnerDocumentation
              category={category}
              purpose={purpose}
              value={terms}
              onChange={setTerms}
            />
          </fieldset>
        </div>
        {step === 5 && (
          <div className="space-y-2 rounded-lg border bg-secondary/20 p-4 text-sm">
            <p className="font-semibold text-primary">Review property changes</p>
            <p>
              {choice.bhk || choice.property_type} · {city} · {photos.length} photo
              {photos.length === 1 ? "" : "s"}
            </p>
            <p>Select a completed step above to check or revise your entries.</p>
          </div>
        )}
      </form>
      {adminTools && (
        <div className="space-y-4" hidden={step !== 3}>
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
        {step > 0 && (
          <Button type="button" variant="outline" onClick={() => setStep((current) => current - 1)}>
            Back
          </Button>
        )}
        <Button type="submit" form="property-editor-form" disabled={locked}>
          {busy ? "Saving…" : step === 5 ? "Save changes" : "Continue"}
        </Button>
        <Button type="button" variant="outline" disabled={locked} onClick={close}>
          Cancel
        </Button>
      </div>
    </section>
  );
}
