import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { ImagePlus, X } from "lucide-react";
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
import { PROPERTY_TYPES } from "@/lib/constants";
import { propertyDetailFieldCopy } from "@/lib/property-detail-field";
import type { Tables } from "@/integrations/supabase/types";

type Application = Tables<"seller_applications">;

const schema = z.object({
  title: z.string().trim().min(3, "Add a property title").max(120),
  category: z.enum(["residential", "commercial", "plot"]),
  purpose: z.enum(["sell", "rent", "lease"]),
  property_type: z.string().min(1).max(60),
  locality: z.string().trim().min(2, "Add the locality").max(100),
  expected_price: z.coerce.number().min(0).optional(),
  carpet_area: z.coerce.number().min(0).optional(),
  bhk: z.string().max(60).optional(),
  address: z.string().trim().max(300).optional(),
  description: z.string().trim().max(2000).optional(),
  owner_name: z.string().trim().min(2, "Add your name").max(100),
  owner_phone: z
    .string()
    .trim()
    .regex(/^[0-9+\s()-]{10,18}$/, "Enter a valid phone number"),
});

type FormState = {
  title: string;
  category: "residential" | "commercial" | "plot";
  purpose: "sell" | "rent" | "lease";
  property_type: string;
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
  property_type: "Apartment",
  locality: "",
  expected_price: "",
  carpet_area: "",
  bhk: "",
  address: "",
  description: "",
  owner_name: "",
  owner_phone: "",
};

export function SellerPropertyForm({
  onCancel,
  onSubmitted,
  initialApplication,
}: {
  onCancel: () => void;
  onSubmitted: () => void;
  initialApplication?: Application;
}) {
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
  const [files, setFiles] = useState<File[]>([]);
  const [existingPhotoPaths, setExistingPhotoPaths] = useState<string[]>(() =>
    (initialApplication?.photo_paths ?? []).filter(
      (path): path is string => typeof path === "string",
    ),
  );
  const [photoPreviews, setPhotoPreviews] = useState<{ file: File; url: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const detailCopy = propertyDetailFieldCopy(form.category);
  useEffect(() => {
    const previews = files.map((file) => ({ file, url: URL.createObjectURL(file) }));
    setPhotoPreviews(previews);
    return () => previews.forEach(({ url }) => URL.revokeObjectURL(url));
  }, [files]);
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
    else setFiles((current) => [...current, ...selected]);
    event.target.value = "";
  }
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = schema.safeParse(form);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Please check the form.");
      return;
    }
    setConfirmOpen(true);
  }

  async function confirmSubmission() {
    const parsed = schema.safeParse(form);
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
      for (const file of files) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
        const path = `${user.id}/${crypto.randomUUID()}-${safeName}`;
        const { error } = await supabase.storage
          .from("property-photos")
          .upload(path, file, { upsert: false, contentType: file.type });
        if (error) throw error;
        uploaded.push(path);
      }
      const p = parsed.data;
      const nextPhotoPaths = [...existingPhotoPaths, ...uploaded];
      const applicationData = {
        title: p.title,
        category: p.category,
        purpose: p.purpose,
        property_type: p.property_type,
        locality: p.locality,
        city: "Pune",
        expected_price: p.expected_price ?? null,
        details: {
          ...initialDetails,
          description: p.description ?? "",
          address: p.address ?? "",
          carpet_area: p.carpet_area ?? null,
          bhk: p.bhk ?? "",
          submitted_from: "seller_portal",
        },
        photo_paths: nextPhotoPaths,
        owner_name: p.owner_name,
        owner_phone: p.owner_phone,
        owner_email: user.email ?? null,
        status: "pending_review",
      };
      if (initialApplication) {
        const { data: updatedApplication, error } = await supabase
          .from("seller_applications")
          .update(applicationData)
          .eq("id", initialApplication.id)
          .eq("owner_user_id", user.id)
          .eq("status", "changes_requested")
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (!updatedApplication)
          throw new Error(
            "This application is no longer open for editing. Refresh your dashboard.",
          );
      } else {
        const { error } = await supabase.rpc("submit_seller_application", {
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
      onSubmitted();
    } catch (error) {
      if (uploaded.length) await supabase.storage.from("property-photos").remove(uploaded);
      const message = error instanceof Error ? error.message : "Could not submit the property.";
      toast.error(
        message.includes("seller_listing_limit_reached")
          ? "You already have two active properties."
          : message,
      );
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
            {initialApplication ? "Update requested" : "New submission"}
          </p>
          <h2 className="mt-1 text-2xl font-semibold text-primary">
            {initialApplication ? "Edit property details" : "Property details"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {initialApplication
              ? "Make the requested changes, then send your updated application back for review."
              : "Your listing will be sent to Nimra Properties for review."}
          </p>
          {initialApplication?.admin_notes && (
            <p className="mt-3 rounded-md border border-gold/40 bg-gold-soft/40 p-3 text-sm">
              <strong>Requested by Nimra Properties:</strong> {initialApplication.admin_notes}
            </p>
          )}
        </div>
        <Button type="button" variant="outline" onClick={onCancel}>
          Back to dashboard
        </Button>
      </div>
      <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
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
        <div className="space-y-1.5">
          <Label htmlFor="seller-category">Category *</Label>
          <select
            id="seller-category"
            className={selectClass}
            value={form.category}
            onChange={set("category")}
          >
            <option value="residential">Residential</option>
            <option value="commercial">Commercial</option>
            <option value="plot">Plot / Land</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="seller-purpose">Listing purpose *</Label>
          <select
            id="seller-purpose"
            className={selectClass}
            value={form.purpose}
            onChange={set("purpose")}
          >
            <option value="sell">Sell</option>
            <option value="rent">Rent</option>
            <option value="lease">Lease</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="seller-type">Property type *</Label>
          <select
            id="seller-type"
            className={selectClass}
            value={form.property_type}
            onChange={set("property_type")}
          >
            {PROPERTY_TYPES.map((type) => (
              <option key={type}>{type}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="seller-locality">Locality *</Label>
          <Input
            id="seller-locality"
            required
            value={form.locality}
            onChange={set("locality")}
            placeholder="e.g. Kharadi"
          />
        </div>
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
        <div className="space-y-1.5">
          <Label htmlFor="seller-area">Carpet area (sq ft)</Label>
          <Input
            id="seller-area"
            type="number"
            min={0}
            value={form.carpet_area}
            onChange={set("carpet_area")}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="seller-bhk">{detailCopy.label}</Label>
          <Input
            id="seller-bhk"
            value={form.bhk}
            onChange={set("bhk")}
            placeholder={detailCopy.placeholder}
          />
        </div>
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="seller-address">Property address (shared with Nimra team)</Label>
          <Input id="seller-address" value={form.address} onChange={set("address")} />
        </div>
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
          {(existingPhotoPaths.length > 0 || photoPreviews.length > 0) && (
            <ul className="grid gap-3 sm:grid-cols-2">
              {existingPhotoPaths.map((path, index) => (
                <li
                  key={`existing-${path}`}
                  className="flex min-w-0 items-center gap-3 rounded-lg border p-2"
                >
                  <img
                    src={supabase.storage.from("property-photos").getPublicUrl(path).data.publicUrl}
                    alt={`Uploaded property photo ${index + 1}`}
                    className="h-14 w-16 rounded object-cover"
                  />
                  <span className="min-w-0 flex-1 truncate text-xs">Photo {index + 1}</span>
                  <button
                    type="button"
                    aria-label={`Remove photo ${index + 1}`}
                    className="rounded p-2 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() =>
                      setExistingPhotoPaths((current) => current.filter((_, i) => i !== index))
                    }
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
              {photoPreviews.map(({ file, url }, index) => (
                <li
                  key={`${file.name}-${file.lastModified}-${file.size}-${index}`}
                  className="flex min-w-0 items-center gap-3 rounded-lg border p-2"
                >
                  <img
                    src={url}
                    alt={`Preview: ${file.name}`}
                    className="h-14 w-16 rounded object-cover"
                  />
                  <span className="min-w-0 flex-1 truncate text-xs">{file.name}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    className="rounded p-2 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <h3 className="text-lg font-semibold text-primary md:col-span-2">Your contact details</h3>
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
        <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end md:col-span-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy
              ? "Sending for review…"
              : initialApplication
                ? "Review and resubmit"
                : "Review and submit"}
          </Button>
        </div>
      </form>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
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
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Go back and review</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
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
