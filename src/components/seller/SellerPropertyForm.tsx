import { TermsConsent } from "@/components/TermsConsent";
import { NIMRA_TERMS_VERSION } from "@/lib/nimra-terms";
import { ListingTypeChoice } from "@/components/property/ListingTypeChoice";
import {
  OwnerDocumentation,
  PrivateLocationFields,
} from "@/components/property/OwnerDocumentation";
import { LocalityInput } from "@/components/property/LocalityInput";
import { OwnerIntakeProgress } from "@/components/property/OwnerIntakeProgress";
import { areaError, readTerms, termsPayload } from "@/lib/listing-terms";
import { OwnerListingOptions, type MediaPlan } from "@/components/property/OwnerListingOptions";
import { useOwnerListingAgreement } from "@/lib/owner-agreement";
import { BuiltArea, ListingTerms } from "@/components/property/ListingTerms";
import { useEffect, useRef, useState } from "react";
import { useBlocker } from "@tanstack/react-router";
import { formatPrice } from "@/lib/format";
import { z } from "zod";
import { toast } from "sonner";
import { ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { parsePhotoMetadata, type PhotoCategory } from "@/lib/property-listing";
import { AmenitySelector } from "@/components/property/AmenitySelector";
import { PhotoPreviewGrid } from "@/components/property/PhotoPreviewGrid";
import type { Tables } from "@/integrations/supabase/types";

export type ApplicationInput = Pick<
  Tables<"seller_applications">,
  | "id"
  | "details"
  | "title"
  | "category"
  | "purpose"
  | "property_type"
  | "locality"
  | "expected_price"
  | "owner_name"
  | "owner_phone"
  | "photo_paths"
  | "admin_notes"
  | "city"
  | "ref_code"
  | "status"
>;

const schema = z.object({
  title: z.string().trim().min(3, "Add a property title").max(120),
  category: z.enum(["residential", "commercial", "plot"]),
  purpose: z.enum(["sell", "rent", "lease"]),
  property_type: z.string().min(1).max(60),
  city: z.string().trim().min(2).max(100),
  project_name: z.string().trim().max(120),
  locality: z.string().trim().min(2, "Add the locality").max(100),
  expected_price: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.coerce.number().min(0).optional(),
  ),
  carpet_area: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().min(0).optional()),
  bhk: z.string().max(60).optional(),
  address: z.string().trim().max(300).optional(),
  description: z.string().trim().max(2000).optional(),
  owner_name: z.string().trim().min(2, "Add your name").max(100).optional(),
  owner_phone: z
    .string()
    .trim()
    .regex(/^[0-9+\s()-]{10,18}$/, "Enter a valid phone number")
    .optional(),
});

type FormState = {
  title: string;
  category: "residential" | "commercial" | "plot";
  purpose: "sell" | "rent" | "lease";
  property_type: string;
  city: string;
  project_name: string;
  locality: string;
  expected_price: string;
  carpet_area: string;
  bhk: string;
  address: string;
  description: string;
  owner_name: string;
  owner_phone: string;
};

const emptyForm: FormState = {
  title: "",
  category: "residential",
  purpose: "sell",
  property_type: "",
  city: "Pune",
  project_name: "",
  locality: "",
  expected_price: "",
  carpet_area: "",
  bhk: "",
  address: "",
  description: "",
  owner_name: "",
  owner_phone: "",
};

const steps = [
  "Basics and location",
  "Pricing and availability",
  "Specifications and amenities",
  "Photos and description",
  "Documentation & ownership",
  "Review and submit",
] as const;

export function SellerPropertyForm({
  onCancel,
  onSubmitted,
  initialApplication,
  revision,
}: {
  onCancel: () => void;
  onSubmitted: () => void;
  initialApplication?: ApplicationInput;
  revision?: { pid: string; expected: string | null; listed_at: string; restart: boolean };
}) {
  const [step, setStep] = useState(0);
  const [leave, setLeave] = useState(false);
  const changed = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const blocker = useBlocker({
    shouldBlockFn: () => changed.current,
    enableBeforeUnload: () => changed.current,
    withResolver: true,
  });
  function goToStep(next: number) {
    setStep(next);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: "start" });
  }
  function cancel() {
    if (changed.current) setLeave(true);
    else onCancel();
  }
  const initialDetails =
    initialApplication?.details && typeof initialApplication.details === "object"
      ? (initialApplication.details as Record<string, unknown>)
      : {};
  const [form, setForm] = useState<FormState>(() =>
    initialApplication
      ? {
          title: initialApplication.title,
          category: initialApplication.category as FormState["category"],
          purpose: initialApplication.purpose as FormState["purpose"],
          property_type: initialApplication.property_type,
          city: initialApplication.city || "Pune",
          project_name: String(initialDetails["project_name"] ?? ""),
          locality: initialApplication.locality ?? "",
          expected_price: initialApplication.expected_price?.toString() ?? "",
          carpet_area: String(initialDetails["carpet_area"] ?? ""),
          bhk: String(initialDetails["bhk"] ?? ""),
          address: String(initialDetails["address"] ?? ""),
          description: String(initialDetails["description"] ?? ""),
          owner_name: initialApplication.owner_name,
          owner_phone: initialApplication.owner_phone,
        }
      : emptyForm,
  );
  const [files, setFiles] = useState<{ id: string; file: File; category: PhotoCategory }[]>([]);
  const [existingPhotoPaths, setExistingPhotoPaths] = useState<string[]>(() =>
    (initialApplication?.photo_paths ?? []).filter(
      (path): path is string => typeof path === "string",
    ),
  );
  const [order, sort] = useState<string[]>(existingPhotoPaths);
  function move(id: string, offset: number) {
    changed.current = true;
    const next = [...order],
      i = next.indexOf(id);
    next.splice(i, 1);
    next.splice(i + offset, 0, id);
    sort(next);
  }
  function remove(id: string) {
    changed.current = true;
    setExistingPhotoPaths((prev) => prev.filter((p) => p !== id));
    setFiles((prev) => prev.filter((p) => p.id !== id));
    sort((prev) => prev.filter((p) => p !== id));
  }
  function replace(id: string, file: File) {
    if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024)
      return void toast.error("Use image files up to 10 MB each.");
    const newId = crypto.randomUUID();
    const category = photoCategories[id] ?? files.find((f) => f.id === id)?.category ?? "Other";
    remove(id);
    sort(order.map((p) => (p === id ? newId : p)));
    setFiles((prev) => [...prev, { id: newId, file, category }]);
  }
  const [photoPreviews, setPhotoPreviews] = useState<Record<string, string>>({});
  const [existingPhotoUrls, setExistingPhotoUrls] = useState<Record<string, string>>({});
  const [amenities, setAmenities] = useState<string[]>(() =>
    Array.isArray(initialDetails["amenities"])
      ? (initialDetails["amenities"] as unknown[]).filter(
          (item): item is string => typeof item === "string",
        )
      : [],
  );
  const initialPhotoMetadata = parsePhotoMetadata(
    initialDetails["photo_metadata"],
    initialApplication?.photo_paths ?? [],
  );
  const [photoCategories, setPhotoCategories] = useState<Record<string, PhotoCategory>>(() =>
    Object.fromEntries(initialPhotoMetadata.map((photo) => [photo.path, photo.category])),
  );
  const [terms, setTerms] = useState(() => readTerms(initialDetails));
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  useEffect(() => {
    const previews = Object.fromEntries(
      files.map(({ id, file }) => [id, URL.createObjectURL(file)]),
    );
    setPhotoPreviews(previews);
    return () => Object.values(previews).forEach((url) => URL.revokeObjectURL(url));
  }, [files]);
  useEffect(() => {
    let active = true;
    if (!existingPhotoPaths.length) {
      setExistingPhotoUrls({});
      return;
    }
    void supabase.storage
      .from("property-photos")
      .createSignedUrls(existingPhotoPaths, 3600)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          toast.error("Could not load existing property photos.");
          setExistingPhotoUrls({});
          return;
        }
        setExistingPhotoUrls(
          Object.fromEntries(
            (data ?? []).flatMap((photo) =>
              photo.path && photo.signedUrl ? [[photo.path, photo.signedUrl]] : [],
            ),
          ),
        );
      });
    return () => {
      active = false;
    };
  }, [existingPhotoPaths]);
  const set =
    (key: keyof FormState) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm((current) => ({ ...current, [key]: event.target.value }));
  function selectFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    if (existingPhotoPaths.length + files.length + selected.length > 8)
      toast.error("You can add up to 8 photos.");
    else if (
      selected.some((file) => !file.type.startsWith("image/") || file.size > 10 * 1024 * 1024)
    )
      toast.error("Use image files up to 10 MB each.");
    else {
      const added = selected.map((file) => ({
        id: crypto.randomUUID(),
        file,
        category: "Other" as const,
      }));
      setFiles((current) => [...current, ...added]);
      sort((prev) => [...prev, ...added.map((p) => p.id)]);
    }
    event.target.value = "";
  }
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 2) {
      const invalid = areaError(terms, form.category, form.carpet_area);
      if (invalid) return void toast.error(invalid);
    }
    if (step === 3 && newListing && files.length === 0 && mediaPlan === "own_photos") {
      toast.error("Upload a photo or choose a Nimra photoshoot.");
      return;
    }
    if (step < steps.length - 1) {
      goToStep(step + 1);
      return;
    }
    const parsed = schema.safeParse(
      revision ? { ...form, owner_name: undefined, owner_phone: undefined } : form,
    );
    const invalid = areaError(terms, form.category, form.carpet_area);
    if (invalid) return void toast.error(invalid);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Please check the form.");
      return;
    }
    setConfirmOpen(true);
  }

  const newListing = !revision && !initialApplication;
  const importingDraft = Boolean(revision && initialApplication?.status === "draft");
  const consent = useOwnerListingAgreement(newListing || importingDraft);
  const [mediaPlan, setMediaPlan] = useState<MediaPlan>("own_photos");
  async function confirmSubmission(draft = false) {
    if (busy) return;
    if (!draft && !termsAccepted)
      return void toast.error("Accept the current Nimra terms before submitting.");
    const invalid = areaError(terms, form.category, form.carpet_area);
    if (invalid) return void toast.error(invalid);
    const parsed = schema.safeParse(
      revision ? { ...form, owner_name: undefined, owner_phone: undefined } : form,
    );
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Please check the form.");
      setConfirmOpen(false);
      return;
    }
    setBusy(true);
    const uploaded: string[] = [];
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError || !user) throw new Error("Your session has expired. Please sign in again.");
      if (!draft) await consent.recordAcceptance();
      if (importingDraft && !draft && order.length === 0)
        throw new Error("Add a property photo before submitting this draft for review.");
      if (newListing && files.length === 0 && mediaPlan === "own_photos")
        throw new Error("Upload a photo or choose a Nimra photoshoot.");
      for (const { file } of files) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
        const path = `${user.id}/${crypto.randomUUID()}-${safeName}`;
        const { error } = await supabase.storage
          .from("property-photos")
          .upload(path, file, { upsert: false, contentType: file.type });
        if (error) throw error;
        uploaded.push(path);
      }
      const p = parsed.data;
      const ordered = order.map((id) => {
        const i = files.findIndex((f) => f.id === id);
        return {
          path: i < 0 ? id : uploaded[i]!,
          category: i < 0 ? (photoCategories[id] ?? "Other") : files[i]!.category,
        };
      });
      const nextPhotoPaths = ordered.map((p) => p.path);
      const applicationData = {
        title: p.title,
        category: p.category,
        purpose: p.purpose,
        property_type: p.property_type,
        locality: p.locality,
        city: p.city,
        expected_price: p.expected_price ?? null,
        details: {
          ...initialDetails,
          description: p.description ?? "",
          ...(!revision ? { project_name: p.project_name } : {}),
          address: p.address ?? "",
          carpet_area: p.category === "plot" ? null : (p.carpet_area ?? null),
          ...termsPayload(terms, p.category, p.purpose),
          bhk: p.bhk ?? "",
          amenities,
          photo_metadata: ordered.map((photo, position) => ({
            ...photo,
            position,
            is_cover: position === 0,
          })),
          submitted_from: "seller_portal",
          ...(newListing ? { media_plan: mediaPlan } : {}),
        },
        photo_paths: nextPhotoPaths,
        owner_name: p.owner_name ?? form.owner_name,
        owner_phone: p.owner_phone ?? form.owner_phone,
        owner_email: user.email ?? null,
        status: "pending_review",
      };
      if (revision) {
        const { error } = await supabase.rpc("save_revision_with_terms", {
          terms_version: NIMRA_TERMS_VERSION,
          accepted_terms: termsAccepted,
          ...revision,
          submit_review: !draft,
          proposed: {
            ...applicationData.details,
            title: p.title,
            category: p.category,
            purpose: p.purpose,
            property_type: p.property_type,
            locality: p.locality,
            price: p.expected_price ?? 0,
            photos: nextPhotoPaths,
          },
        });
        if (error)
          throw new Error(
            "Could not save changes. Refresh the dashboard and check the latest listing.",
          );
        toast.success(
          draft
            ? importingDraft
              ? "Draft saved. Your property stays private."
              : "Draft saved. Your live listing is unchanged."
            : importingDraft
              ? "Submitted for review. Nimra will publish it after approval."
              : "Update sent for review. Your current listing stays live.",
        );
        setConfirmOpen(false);
        changed.current = false;
        onSubmitted();
        return;
      }
      if (initialApplication) {
        const { data: updatedApplication, error } = await supabase.rpc(
          "resubmit_seller_application_with_terms",
          {
            application: initialApplication.id,
            _data: applicationData,
            terms_version: NIMRA_TERMS_VERSION,
            accepted_terms: termsAccepted,
          },
        );
        if (error) throw error;
        if (!updatedApplication)
          throw new Error(
            "This application is no longer open for editing. Refresh your dashboard.",
          );
      } else {
        const { error } = await supabase.rpc("submit_seller_application_with_terms", {
          terms_version: NIMRA_TERMS_VERSION,
          accepted_terms: termsAccepted,
          _data: applicationData,
        });
        if (error) throw error;
      }
      const removedPhotoPaths = (initialApplication?.photo_paths ?? []).filter(
        (path) => !existingPhotoPaths.includes(path),
      );
      if (removedPhotoPaths.length) {
        const { error: removeError } = await supabase.storage
          .from("property-photos")
          .remove(removedPhotoPaths);
        if (removeError)
          toast.error("Your update was sent, but a removed photo could not be deleted.");
      }
      toast.success(
        initialApplication
          ? "Your updated property has been sent for review."
          : "Your property has been sent for review.",
      );
      setConfirmOpen(false);
      changed.current = false;
      onSubmitted();
    } catch (error) {
      if (uploaded.length) await supabase.storage.from("property-photos").remove(uploaded);
      const message = error instanceof Error ? error.message : "Could not submit the property.";
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }
  const selectClass = "h-10 w-full rounded-md border bg-card px-3 text-sm";
  return (
    <section className="rounded-xl border bg-card p-5 md:p-7">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-gold">
            {revision
              ? "Published listing"
              : initialApplication
                ? "Update requested"
                : "New submission"}
          </p>
          <h2 className="mt-1 text-2xl font-semibold text-primary">
            {initialApplication ? "Edit property details" : "Property details"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {revision
              ? "Your approved listing stays visible until the team approves this update."
              : initialApplication
                ? "Make the requested changes, then send your updated application back for review."
                : "Your listing will be sent to Nimra Properties for review."}
          </p>
          {initialApplication?.admin_notes && (
            <p className="mt-3 rounded-md border border-gold/40 bg-gold-soft/40 p-3 text-sm">
              <strong>Requested by Nimra Properties:</strong> {initialApplication.admin_notes}
            </p>
          )}
        </div>
        <Button type="button" variant="outline" onClick={cancel}>
          Back to dashboard
        </Button>
      </div>
      <div className="mb-5">
        <OwnerIntakeProgress step={step} onBack={goToStep} labels={steps} />
      </div>
      <h3
        ref={heading}
        tabIndex={-1}
        className="mb-3 scroll-mt-24 text-lg font-semibold text-primary outline-none"
      >
        {steps[step]}
      </h3>
      <form
        onSubmit={submit}
        onChangeCapture={() => {
          changed.current = true;
        }}
        className="grid gap-4 md:grid-cols-2"
      >
        {step === 0 && (
          <>
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="seller-property-title">Property title *</Label>
              <Input
                id="seller-property-title"
                required
                minLength={3}
                maxLength={120}
                value={form.title}
                onChange={set("title")}
                placeholder="e.g. 2 BHK apartment in Dhanori"
              />
            </div>
            <ListingTypeChoice
              value={form}
              onChange={(choice) => {
                changed.current = true;
                setForm((current) => ({ ...current, ...choice }));
              }}
            />
            <div className="space-y-1.5">
              <Label htmlFor="seller-purpose">Listing purpose *</Label>
              <select
                id="seller-purpose"
                className={selectClass}
                value={form.purpose}
                onChange={set("purpose")}
              >
                <option value="sell">For Sale</option>
                <option value="rent">For Rent</option>
                <option value="lease">For Lease</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="seller-city">City *</Label>
              <Input
                id="seller-city"
                value={form.city}
                onChange={set("city")}
                required
                minLength={2}
                maxLength={100}
                readOnly={Boolean(revision)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="seller-locality">Locality *</Label>
              <LocalityInput
                city={form.city}
                id="seller-locality"
                required
                value={form.locality}
                onChange={set("locality")}
                placeholder="e.g. Kharadi"
              />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              {!revision && (
                <div className="mb-3 space-y-1.5">
                  <Label htmlFor="seller-project">Society or building name (optional)</Label>
                  <Input
                    id="seller-project"
                    value={form.project_name}
                    onChange={set("project_name")}
                    maxLength={120}
                  />
                </div>
              )}
              <Label htmlFor="seller-address">Property address (shared with Nimra team)</Label>
              <Input id="seller-address" value={form.address} onChange={set("address")} />
            </div>
          </>
        )}
        {step === 0 && <PrivateLocationFields value={terms} onChange={setTerms} />}
        {step === 1 && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="seller-price">Expected price (₹)</Label>
              <Input
                id="seller-price"
                type="number"
                min={0}
                value={form.expected_price}
                onChange={set("expected_price")}
              />
            </div>
            <ListingTerms
              part="pricing"
              category={form.category}
              purpose={form.purpose}
              value={terms}
              onChange={setTerms}
            />
          </>
        )}
        {step === 2 && (
          <>
            {form.category !== "plot" && (
              <div className="space-y-1.5">
                <Label htmlFor="seller-area">Carpet area (sq ft)</Label>
                <Input
                  id="seller-area"
                  step="any"
                  type="number"
                  min={0}
                  value={form.carpet_area}
                  onChange={set("carpet_area")}
                />
              </div>
            )}
            {form.category !== "plot" && <BuiltArea value={terms} onChange={setTerms} />}
            <ListingTerms
              part="specifications"
              category={form.category}
              purpose={form.purpose}
              value={terms}
              onChange={setTerms}
            />
            <div className="space-y-2 md:col-span-2">
              <Label>Amenities</Label>
              <p className="text-xs text-muted-foreground">
                Select the facilities and features available at the property.
              </p>
              <AmenitySelector value={amenities} onChange={setAmenities} />
            </div>
          </>
        )}
        {step === 3 && (
          <>
            {(newListing || importingDraft) && (
              <OwnerListingOptions
                part="media"
                consent={consent}
                mediaPlan={mediaPlan}
                onMediaPlan={setMediaPlan}
              />
            )}
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="seller-description">Description</Label>
              <Textarea
                id="seller-description"
                rows={4}
                maxLength={2000}
                value={form.description}
                onChange={set("description")}
                placeholder="Tell buyers about the property and nearby facilities."
              />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="seller-photos">Property photos (up to 8, 10 MB each)</Label>
              <label
                htmlFor="seller-photos"
                className="flex min-h-20 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed bg-background px-4 py-5 text-sm text-muted-foreground hover:border-primary hover:text-primary"
              >
                <ImagePlus className="h-5 w-5" /> Choose photos
              </label>
              <input
                id="seller-photos"
                className="sr-only"
                type="file"
                accept="image/*"
                multiple
                onChange={selectFiles}
              />
              <PhotoPreviewGrid
                photos={[
                  ...existingPhotoPaths.map((path, index) => ({
                    id: path,
                    name: `Uploaded photo ${index + 1}`,
                    src: existingPhotoUrls[path] ?? "",
                    category: photoCategories[path] ?? ("Other" as PhotoCategory),
                  })),
                  ...files.map((photo) => ({
                    id: photo.id,
                    name: photo.file.name,
                    src: photoPreviews[photo.id] ?? "",
                    category: photo.category,
                  })),
                ].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))}
                onMove={move}
                onReplace={replace}
                onCover={(id) => move(id, -order.indexOf(id))}
                onCategoryChange={(id, category) => {
                  if (existingPhotoPaths.includes(id))
                    setPhotoCategories((current) => ({ ...current, [id]: category }));
                  else
                    setFiles((current) =>
                      current.map((photo) => (photo.id === id ? { ...photo, category } : photo)),
                    );
                }}
                onRemove={remove}
              />
            </div>
          </>
        )}
        {step === 4 && (
          <OwnerDocumentation
            category={form.category}
            purpose={form.purpose}
            value={terms}
            onChange={setTerms}
          />
        )}
        {step === 5 && (
          <>
            <div className="space-y-3 rounded-xl border bg-secondary/30 p-4 md:col-span-2">
              <p className="font-semibold">{form.title}</p>
              <p className="text-sm text-muted-foreground">
                {form.locality}, {form.city}
              </p>
              {form.expected_price && (
                <p>{formatPrice(Number(form.expected_price), form.purpose)}</p>
              )}
              <p className="text-sm">
                {order.length} {order.length === 1 ? "photo" : "photos"}
                {amenities.length ? ` · ${amenities.length} amenities` : ""}
              </p>
              <div className="flex flex-wrap gap-2">
                {steps.slice(0, -1).map((label, index) => (
                  <Button
                    key={label}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => goToStep(index)}
                  >
                    Edit {label.toLowerCase()}
                  </Button>
                ))}
              </div>
            </div>
            {newListing && (
              <OwnerListingOptions
                part="agreement"
                consent={consent}
                mediaPlan={mediaPlan}
                onMediaPlan={setMediaPlan}
              />
            )}
            {importingDraft && (
              <p className="md:col-span-2 text-sm text-muted-foreground">
                By submitting this draft, you authorize Nimra to publish the reviewed property
                details and photos after approval. Saving as a draft keeps it private.
              </p>
            )}
            {!revision && (
              <>
                <h3 className="text-lg font-semibold text-primary md:col-span-2">
                  Your contact details
                </h3>
                <div className="space-y-1.5">
                  <Label htmlFor="seller-owner-name">Name *</Label>
                  <Input
                    id="seller-owner-name"
                    required
                    value={form.owner_name}
                    onChange={set("owner_name")}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="seller-owner-phone">Mobile *</Label>
                  <Input
                    id="seller-owner-phone"
                    required
                    inputMode="tel"
                    value={form.owner_phone}
                    onChange={set("owner_phone")}
                  />
                </div>
              </>
            )}
          </>
        )}
        <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end md:col-span-2">
          <Button type="button" variant="outline" onClick={cancel}>
            Cancel
          </Button>
          {step > 0 && (
            <Button type="button" variant="outline" onClick={() => goToStep(step - 1)}>
              Back
            </Button>
          )}
          {revision && step === steps.length - 1 && (
            <Button
              type="button"
              value="draft"
              onClick={(e) => {
                if (e.currentTarget.form?.reportValidity()) void confirmSubmission(true);
              }}
              variant="outline"
              disabled={busy}
            >
              Save as Draft
            </Button>
          )}
          <Button type="submit" disabled={busy}>
            {step < steps.length - 1
              ? "Continue"
              : busy
                ? "Sending for review…"
                : revision
                  ? "Submit for Review"
                  : initialApplication
                    ? "Review and resubmit"
                    : "Review and submit"}
          </Button>
        </div>
      </form>
      <AlertDialog
        open={leave || blocker.status === "blocked"}
        onOpenChange={(open) => {
          if (open) return;
          setLeave(false);
          if (blocker.status === "blocked") blocker.reset();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave the listing editor?</AlertDialogTitle>
            <AlertDialogDescription>
              Changes made since you last saved will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                changed.current = false;
                setLeave(false);
                if (blocker.status === "blocked") blocker.proceed();
                else onCancel();
              }}
            >
              Leave editor
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          setConfirmOpen(open);
          if (!open) setTermsAccepted(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {initialApplication
                ? "Resubmit your updated property?"
                : "Submit this property for review?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Please review your details and photos. Once submitted, you cannot edit the application
              while Nimra Properties reviews it. If the team requests changes, you can edit and
              resubmit it again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <TermsConsent
            checked={termsAccepted}
            onCheckedChange={setTermsAccepted}
            action="submit your property"
            disabled={busy}
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Go back and review</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy || !termsAccepted}
              onClick={(event) => {
                event.preventDefault();
                void confirmSubmission();
              }}
            >
              {busy ? "Submitting…" : "Yes, submit for review"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
