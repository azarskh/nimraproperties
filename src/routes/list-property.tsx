import { ownerIntakeSteps } from "@/lib/owner-intake";
import { OwnerIntakeProgress } from "@/components/property/OwnerIntakeProgress";
import { productionOrigin } from "@/lib/production-url";
import { areaError, readTerms, termsPayload } from "@/lib/listing-terms";
import { OwnerListingOptions, type MediaPlan } from "@/components/property/OwnerListingOptions";
import { useOwnerListingAgreement } from "@/lib/owner-agreement";
import { BuiltArea, ListingTerms } from "@/components/property/ListingTerms";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { phoneField, sellerAccess, authMessage } from "@/lib/seller-auth";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { ImagePlus, Mail, Phone } from "lucide-react";
import villa from "@/assets/hero-villa.jpg";
import { PublicLayout } from "@/components/public/PublicLayout";
import { ValuePillars } from "@/components/public/ValuePillars";
import { WhatsAppIcon } from "@/components/brand/WhatsAppIcon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { BHK_OPTIONS, CONTACT, telHref, waHref } from "@/lib/constants";
import { propertyDetailFieldCopy } from "@/lib/property-detail-field";
import { propertyTypesFor, type PhotoCategory } from "@/lib/property-listing";
import { AmenitySelector } from "@/components/property/AmenitySelector";
import { PhotoPreviewGrid } from "@/components/property/PhotoPreviewGrid";

export const Route = createFileRoute("/list-property")({
  head: () => ({
    links: [{ rel: "canonical", href: productionOrigin + "/list-property" }],
    meta: [
      { title: "List Your Property in Pune | Nimra Properties" },
      {
        name: "description",
        content:
          "Submit your property to Nimra Properties for review and track its progress from your Owner account.",
      },
      { property: "og:title", content: "List Your Property | Nimra Properties" },
      { property: "og:description", content: "Get the right exposure for your property in Pune." },
    ],
  }),
  component: ListProperty,
});

const schema = z.object({
  title: z.string().trim().min(3, "Add a property title").max(120),
  category: z.enum(["residential", "commercial", "plot"]),
  purpose: z.enum(["sell", "rent", "lease"]),
  property_type: z.string().min(1).max(60),
  locality: z.string().trim().min(2, "Add the locality").max(100),
  expected_price: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.coerce.number().min(0).optional(),
  ),
  carpet_area: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().min(0).optional()),
  bhk: z.string().max(60).optional(),
  address: z.string().trim().max(300).optional(),
  description: z.string().trim().max(2000).optional(),
  owner_name: z.string().trim().min(2, "Add your name").max(100),
  owner_phone: phoneField,
  owner_email: z.string().trim().email("Enter a valid email").max(255).optional().or(z.literal("")),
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
  owner_email: string;
};

const DRAFT_KEY = "nimra:public-owner-listing:v1";

function ListProperty() {
  const navigate = useNavigate();
  const [f, setF] = useState<FormState>({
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
    owner_email: "",
  });
  const [step, setStep] = useState(0);
  const [stepError, setStepError] = useState("");
  const [draftStatus, setDraftStatus] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  function goTo(target: number) {
    setStepError("");
    setStep(target);
    requestAnimationFrame(() => heading.current?.focus());
  }

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(DRAFT_KEY);
      if (!stored) return;
      const draft = z
        .object({
          fields: z.record(z.string(), z.string()).optional(),
          amenities: z.string().array().optional(),
          values: z.record(z.string(), z.string()).optional(),
          mediaPlan: z.enum(["own_photos", "nimra_photoshoot"]).optional(),
        })
        .safeParse(JSON.parse(stored));
      if (!draft.success) return;
      const { fields, amenities, values, mediaPlan } = draft.data;
      const category = z
        .enum(["residential", "commercial", "plot"])
        .catch("residential")
        .parse(fields?.["category"]);
      const purpose = z.enum(["sell", "rent", "lease"]).catch("sell").parse(fields?.["purpose"]);
      const types = propertyTypesFor(category);
      setF((current) => ({
        ...current,
        title: fields?.["title"] ?? "",
        category,
        purpose,
        property_type: types.find((type) => type === fields?.["property_type"]) ?? types[0] ?? "",
        locality: fields?.["locality"] ?? "",
        expected_price: fields?.["expected_price"] ?? "",
        carpet_area: fields?.["carpet_area"] ?? "",
        bhk: fields?.["bhk"] ?? "",
        description: fields?.["description"] ?? "",
      }));
      if (amenities) setAmenities(amenities);
      if (values) setTerms((current) => ({ ...current, values }));
      if (mediaPlan) setMediaPlan(mediaPlan);
      setDraftStatus(
        "Draft restored. Add contact information, address and photos again before submitting.",
      );
    } catch {
      // The form remains usable without session storage.
    }
  }, []);

  const [photos, setPhotos] = useState<{ id: string; file: File; category: PhotoCategory }[]>([]);
  const [amenities, setAmenities] = useState<string[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<Record<string, string>>({});
  const [accountStep, setAccountStep] = useState(false);
  const [accountMode, setAccountMode] = useState<"signup" | "signin">("signup");
  const [accountEmail, setAccountEmail] = useState("");
  const [password, setPassword] = useState("");
  const [terms, setTerms] = useState(() => readTerms());
  const [busy, setBusy] = useState(false);
  const detailField = propertyDetailFieldCopy(f.category);
  const set =
    (k: keyof FormState) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setF((s) => ({ ...s, [k]: e.target.value }));

  useEffect(() => {
    const previews = Object.fromEntries(
      photos.map(({ id, file }) => [id, URL.createObjectURL(file)]),
    );
    setPhotoPreviews(previews);
    return () => Object.values(previews).forEach((url) => URL.revokeObjectURL(url));
  }, [photos]);

  function chooseFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []);
    const next = [
      ...photos,
      ...selected.map((file) => ({ id: crypto.randomUUID(), file, category: "Other" as const })),
    ];
    if (next.length > 8) {
      toast.error("You can add up to 8 photos.");
      e.target.value = "";
      return;
    }
    if (selected.some((file) => !file.type.startsWith("image/") || file.size > 10 * 1024 * 1024)) {
      toast.error("Use image files up to 10 MB each.");
      e.target.value = "";
      return;
    }
    setPhotos(next);
    e.target.value = "";
  }

  const consent = useOwnerListingAgreement();
  const [mediaPlan, setMediaPlan] = useState<MediaPlan>("own_photos");
  function saveDraft() {
    const {
      title,
      category,
      purpose,
      property_type,
      locality,
      expected_price,
      carpet_area,
      bhk,
      description,
    } = f;
    try {
      sessionStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          fields: {
            title,
            category,
            purpose,
            property_type,
            locality,
            expected_price,
            carpet_area,
            bhk,
            description,
          },
          amenities,
          values: terms.values,
          mediaPlan,
        }),
      );
      setDraftStatus(
        "Draft saved in this tab. Contact details, exact address and photos were excluded.",
      );
    } catch {
      setDraftStatus("Draft storage is unavailable. Keep this tab open to retain your entries.");
    }
  }

  async function submitProperty(userId: string, email?: string) {
    const parsed = schema.safeParse(f);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Please check the form.");
      return;
    }
    setBusy(true);
    const uploaded: string[] = [];
    try {
      await consent.recordAcceptance();
      if (photos.length === 0 && mediaPlan === "own_photos")
        throw new Error("Upload a photo or choose a Nimra photoshoot.");
      for (const { file } of photos) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
        const path = `${userId}/${crypto.randomUUID()}-${safeName}`;
        const { error } = await supabase.storage
          .from("property-photos")
          .upload(path, file, { upsert: false, contentType: file.type });
        if (error) throw error;
        uploaded.push(path);
      }
      const p = parsed.data;
      const details = {
        description: p.description ?? "",
        address: p.address ?? "",
        carpet_area: p.category === "plot" ? null : (p.carpet_area ?? null),
        ...termsPayload(terms, p.category, p.purpose),
        bhk: p.bhk ?? "",
        amenities,
        photo_metadata: uploaded.map((path, position) => ({
          path,
          category: photos[position]?.category ?? "Other",
          position,
          is_cover: position === 0,
        })),
        submitted_from: "seller_portal",
        media_plan: mediaPlan,
      };
      const { error } = await supabase.rpc("submit_seller_application", {
        _data: {
          title: p.title,
          category: p.category,
          purpose: p.purpose,
          property_type: p.property_type,
          locality: p.locality,
          city: "Pune",
          expected_price: p.expected_price ?? null,
          details,
          photo_paths: uploaded,
          owner_name: p.owner_name,
          owner_phone: p.owner_phone,
          owner_email: email || accountEmail || p.owner_email || null,
        },
      });
      if (error) throw error;
      try {
        sessionStorage.removeItem(DRAFT_KEY);
      } catch {
        // Draft storage may be unavailable.
      }
      uploaded.length = 0;
      toast.success("Your property is with our team for review.");
      await navigate({ to: "/seller/dashboard" });
    } catch (error) {
      if (uploaded.length) await supabase.storage.from("property-photos").remove(uploaded);
      const message = error instanceof Error ? error.message : "Could not submit your property.";
      toast.error(
        message.includes("seller_listing_limit_reached")
          ? "You already have two active properties. Contact Nimra Properties if you need help."
          : authMessage(
              error,
              "Could not send the listing. Your details are still here. Try signing in and submitting again.",
            ),
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitAsCurrentOwner() {
    if (busy) return;
    setBusy(true);
    setStepError("");
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      if (data.session) {
        const kind = await supabase.rpc("customer_kind");
        if (kind.error) throw kind.error;
        if (kind.data === "seller") {
          await submitProperty(data.session.user.id, data.session.user.email);
          return;
        }
        if (kind.data === "locked") {
          setStepError("Change your temporary password from your account before submitting.");
          return;
        }
      }
      setAccountStep(true);
    } catch {
      setStepError("We couldn’t check your account. Try again to continue.");
    } finally {
      setBusy(false);
    }
  }

  async function createAccountAndSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!schema.safeParse(f).success) {
      toast.error(schema.safeParse(f).error?.issues[0]?.message ?? "Check your property details.");
      return;
    }

    if (busy) return;
    setBusy(true);
    try {
      const id = await sellerAccess(
        accountMode,
        accountEmail,
        password,
        f.owner_name,
        f.owner_phone,
      );
      const kind = await supabase.rpc("customer_kind");
      if (kind.data === "locked") {
        toast.error("Change your temporary password in your dashboard first.");
        await navigate({ to: "/seller/dashboard" });
        return;
      }
      setAccountMode("signin");
      await submitProperty(id);
    } catch (error) {
      toast.error(
        authMessage(
          error,
          accountMode === "signup"
            ? "We couldn't create your account. Please try again."
            : undefined,
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  const sel = "h-10 w-full rounded-md border bg-card px-3 text-sm";
  const steps = [
    <>
      <div className="space-y-1.5 md:col-span-2">
        <Label htmlFor="property-title">Property title *</Label>
        <Input
          id="property-title"
          required
          minLength={3}
          maxLength={120}
          value={f.title}
          onChange={set("title")}
          placeholder="e.g. 2 BHK apartment in Dhanori"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="property-category">Category *</Label>
        <select
          id="property-category"
          className={sel}
          value={f.category}
          onChange={(event) => {
            const category = event.target.value as FormState["category"];
            setF((current) => ({
              ...current,
              category,
              property_type: propertyTypesFor(category)[0] ?? "",
              bhk: "",
            }));
          }}
        >
          <option value="residential">Residential</option>
          <option value="commercial">Commercial</option>
          <option value="plot">Plot / Land</option>
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="listing-purpose">Listing purpose *</Label>
        <select id="listing-purpose" className={sel} value={f.purpose} onChange={set("purpose")}>
          <option value="sell">For Sale</option>
          <option value="rent">For Rent</option>
          <option value="lease">For Lease</option>
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="property-type">Property type *</Label>
        <select
          id="property-type"
          className={sel}
          value={f.property_type}
          onChange={set("property_type")}
        >
          {propertyTypesFor(f.category).map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="property-locality">Locality *</Label>
        <Input
          id="property-locality"
          required
          minLength={2}
          value={f.locality}
          onChange={set("locality")}
          placeholder="e.g. Kharadi"
        />
      </div>
      <div className="space-y-1.5 md:col-span-2">
        <Label htmlFor="address">Property address (shared with Nimra team)</Label>
        <Input id="address" value={f.address} onChange={set("address")} />
      </div>
    </>,
    <>
      {f.category !== "plot" && (
        <div className="space-y-1.5">
          <Label htmlFor="area">Carpet area (sq ft)</Label>
          <Input
            id="area"
            step="any"
            type="number"
            min={0}
            value={f.carpet_area}
            onChange={set("carpet_area")}
          />
        </div>
      )}
      {f.category !== "plot" && <BuiltArea value={terms} onChange={setTerms} />}
      <ListingTerms
        part="specifications"
        category={f.category}
        purpose={f.purpose}
        value={terms}
        onChange={setTerms}
      />
      <div className="space-y-1.5">
        <Label htmlFor="bedrooms">{detailField.label}</Label>
        {f.category === "residential" ? (
          <select id="bedrooms" className={sel} value={f.bhk} onChange={set("bhk")}>
            <option value="">Select configuration</option>
            {BHK_OPTIONS.filter((option) => option !== "Not applicable" && option !== "5+ BHK").map(
              (option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ),
            )}
          </select>
        ) : (
          <Input
            id="bedrooms"
            value={f.bhk}
            onChange={set("bhk")}
            placeholder={detailField.placeholder}
          />
        )}
      </div>
      <div className="space-y-2 md:col-span-2">
        <Label>Amenities</Label>
        <p className="text-xs text-muted-foreground">
          Select every feature available at this property.
        </p>
        <AmenitySelector value={amenities} onChange={setAmenities} />
      </div>
    </>,
    <>
      <div className="space-y-1.5">
        <Label htmlFor="expected-price">Expected price (₹)</Label>
        <Input
          id="expected-price"
          type="number"
          min={0}
          value={f.expected_price}
          onChange={set("expected_price")}
        />
      </div>
      <ListingTerms
        part="pricing"
        category={f.category}
        purpose={f.purpose}
        value={terms}
        onChange={setTerms}
      />
    </>,
    <>
      <div className="space-y-1.5 md:col-span-2">
        <Label htmlFor="property-description">Description</Label>
        <Textarea
          id="property-description"
          rows={4}
          maxLength={2000}
          value={f.description}
          onChange={set("description")}
          placeholder="Tell buyers about the property, condition and nearby facilities."
        />
      </div>
      <div className="space-y-2 md:col-span-2">
        <OwnerListingOptions
          part="media"
          consent={consent}
          mediaPlan={mediaPlan}
          onMediaPlan={setMediaPlan}
        />
        <Label htmlFor="property-photos">Property photos (up to 8, 10 MB each)</Label>
        <label
          htmlFor="property-photos"
          className="flex min-h-24 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed bg-background px-4 py-5 text-sm text-muted-foreground hover:border-primary hover:text-primary"
        >
          <ImagePlus className="h-5 w-5" /> Choose photos
        </label>
        <input
          id="property-photos"
          className="sr-only"
          type="file"
          accept="image/*"
          multiple
          onChange={chooseFiles}
        />
        <PhotoPreviewGrid
          photos={photos.map((photo) => ({
            id: photo.id,
            name: photo.file.name,
            src: photoPreviews[photo.id] ?? "",
            category: photo.category,
          }))}
          onCategoryChange={(id, category) =>
            setPhotos((current) =>
              current.map((photo) => (photo.id === id ? { ...photo, category } : photo)),
            )
          }
          onRemove={(id) => setPhotos((current) => current.filter((photo) => photo.id !== id))}
        />
      </div>
      <p className="col-span-full text-sm text-muted-foreground">
        You can add an optional video walkthrough from the Owner dashboard once the listing is
        published.
      </p>
    </>,
    <>
      <div className="space-y-1.5">
        <Label htmlFor="owner-name">Name *</Label>
        <Input id="owner-name" required value={f.owner_name} onChange={set("owner_name")} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="owner-mobile">Mobile *</Label>
        <Input
          id="owner-mobile"
          required
          inputMode="tel"
          value={f.owner_phone}
          onChange={set("owner_phone")}
        />
      </div>
      <div className="space-y-1.5 md:col-span-2">
        <Label htmlFor="owner-email">Email for your account</Label>
        <Input
          id="owner-email"
          type="email"
          value={f.owner_email}
          onChange={set("owner_email")}
          placeholder="We’ll prefill this for account setup"
        />
      </div>
      <div className="col-span-full rounded-lg border bg-secondary/40 p-4 text-sm">
        <p className="font-semibold text-primary">{f.title}</p>
        <p className="mt-1">
          {f.property_type} · {f.locality}
        </p>
        <p className="mt-1">
          {f.expected_price
            ? `₹${Number(f.expected_price).toLocaleString("en-IN")}`
            : "Asking price to confirm"}
        </p>
        <p className="mt-1">
          {photos.length} photos ·{" "}
          {mediaPlan === "nimra_photoshoot" ? "Photography requested" : "Owner photos"}
        </p>
        <p className="mt-2 text-muted-foreground">Select a completed step above to make changes.</p>
      </div>
      <OwnerListingOptions
        part="agreement"
        consent={consent}
        mediaPlan={mediaPlan}
        onMediaPlan={setMediaPlan}
      />
    </>,
  ];

  return (
    <PublicLayout>
      <section className="relative mx-auto max-w-7xl overflow-hidden md:mt-4 md:rounded-2xl">
        <img
          src={villa}
          alt=""
          width={1600}
          height={912}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-cream via-cream/90 to-transparent" />
        <div className="relative px-5 py-10 md:px-12 md:py-16">
          <p className="text-xs font-semibold uppercase tracking-widest text-gold">
            List your property
          </p>
          <h1 className="mt-2 max-w-lg text-3xl font-semibold text-primary md:text-5xl">
            Get the right exposure for <span className="text-gold">your property</span>
          </h1>
          <p className="mt-3 max-w-lg text-sm text-foreground/75 md:text-base">
            Your details will be reviewed by our team. A listing only goes public after approval.
          </p>
        </div>
      </section>
      <div className="mx-auto mt-6 max-w-7xl px-4">
        <div className="rounded-xl border bg-card p-5">
          <ValuePillars variant="row" />
        </div>
      </div>
      <div className="mx-auto mt-6 grid max-w-7xl gap-6 px-4 pb-12 lg:grid-cols-[1fr_340px]">
        <div className="rounded-xl border bg-card p-5 md:p-8">
          <form
            onSubmit={
              accountStep
                ? createAccountAndSubmit
                : (e) => {
                    e.preventDefault();
                    if (step === 1) {
                      const invalid = areaError(terms, f.category, f.carpet_area);
                      if (invalid) return setStepError(invalid);
                    }
                    if (step === 3 && !photos.length && mediaPlan === "own_photos") {
                      return setStepError("Add a photo or request a Nimra photoshoot.");
                    }
                    if (step < steps.length - 1) return goTo(step + 1);
                    const result = schema.safeParse(f);
                    if (!result.success)
                      return setStepError(result.error.issues[0]?.message ?? "Check your details.");
                    if (consent.loading || consent.failed)
                      return setStepError("Load the current Owner agreement before continuing.");
                    if (consent.agreement && !consent.accepted)
                      return setStepError("Read and accept the Owner agreement before submitting.");
                    setAccountEmail(f.owner_email);
                    void submitAsCurrentOwner();
                  }
            }
            className="grid gap-4 md:grid-cols-2"
          >
            {!accountStep ? (
              <>
                <OwnerIntakeProgress step={step} onBack={goTo} />
                <h2 ref={heading} tabIndex={-1} className="text-section-title col-span-full">
                  {ownerIntakeSteps[step]}
                </h2>
                {steps[step]}
                {stepError && (
                  <p role="alert" className="col-span-full text-sm text-destructive">
                    {stepError}
                  </p>
                )}
                <div className="col-span-full flex flex-wrap items-center gap-2 border-t pt-4">
                  {step > 0 && (
                    <Button type="button" variant="outline" onClick={() => goTo(step - 1)}>
                      Back
                    </Button>
                  )}
                  <Button type="button" variant="outline" onClick={saveDraft}>
                    Save draft in this tab
                  </Button>
                  <Button type="submit" className="sm:ml-auto" disabled={busy}>
                    {busy
                      ? "Please wait…"
                      : step === steps.length - 1
                        ? "Continue to submit"
                        : "Continue"}
                  </Button>
                </div>
                {draftStatus && (
                  <p role="status" className="col-span-full text-xs text-muted-foreground">
                    {draftStatus}
                  </p>
                )}
              </>
            ) : (
              <>
                <div className="rounded-lg bg-secondary/60 p-4 text-sm md:col-span-2">
                  <p className="font-medium text-primary">Your property details are ready</p>
                  <p className="mt-1 text-muted-foreground">
                    Create or sign in to your Owner account to submit a new property. If Nimra has
                    already listed this property for you, ask the team for your private Owner
                    account setup link instead of submitting a duplicate. Your entries stay here
                    while this tab remains open.
                  </p>
                </div>
                <div className="space-y-1.5 md:col-span-2">
                  <Label htmlFor="account-email">Owner account email</Label>
                  <Input
                    id="account-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={accountEmail}
                    onChange={(e) => setAccountEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5 md:col-span-2">
                  <Label htmlFor="account-password">
                    {accountMode === "signup" ? "Create password" : "Password"}
                  </Label>
                  <PasswordInput
                    key={accountMode}
                    label="password"
                    id="account-password"
                    required
                    minLength={accountMode === "signup" ? 8 : undefined}
                    aria-describedby={accountMode === "signup" ? "listing-hint" : undefined}
                    autoComplete={accountMode === "signup" ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                {accountMode === "signup" && (
                  <p className="text-sm text-muted-foreground md:col-span-2" id="listing-hint">
                    Use at least 8 characters. Your email and phone remain unverified.
                  </p>
                )}{" "}
                <Button type="submit" className="md:col-span-2" disabled={busy}>
                  {busy
                    ? "Please wait…"
                    : accountMode === "signup"
                      ? "Create account and send for review"
                      : "Sign in and send for review"}
                </Button>
                <button
                  type="button"
                  className="text-sm text-primary underline underline-offset-4 md:col-span-2"
                  disabled={busy}
                  onClick={() => {
                    setPassword("");
                    setAccountMode(accountMode === "signup" ? "signin" : "signup");
                  }}
                >
                  {accountMode === "signup"
                    ? "Already have an Owner account? Sign in"
                    : "Need a new Owner account? Create one"}
                </button>
                <button
                  type="button"
                  className="text-sm text-muted-foreground underline underline-offset-4 md:col-span-2"
                  disabled={busy}
                  onClick={() => {
                    setPassword("");
                    setAccountStep(false);
                  }}
                >
                  Back to property details
                </button>
              </>
            )}
          </form>
        </div>
        <aside className="h-fit space-y-3 rounded-xl border bg-card p-5 text-sm">
          <h2 className="text-section-title">Need help listing?</h2>
          <a href={telHref(CONTACT.callPhone)} className="flex items-center gap-2">
            <Phone className="h-4 w-4 text-primary" />
            Call us {CONTACT.callPhone}
          </a>
          <a
            href={waHref(CONTACT.whatsappPhone)}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2"
          >
            <WhatsAppIcon className="h-4 w-4 text-whatsapp" />
            WhatsApp {CONTACT.whatsappPhone}
          </a>
          <a href={`mailto:${CONTACT.email}`} className="flex items-center gap-2 break-all">
            <Mail className="h-4 w-4 text-primary" />
            {CONTACT.email}
          </a>
          <div className="border-t pt-4">
            <h3 className="font-semibold text-primary">What happens next?</h3>
            <ol className="mt-2 list-inside list-decimal space-y-1.5 text-muted-foreground">
              <li>Create your Owner account</li>
              <li>Send your details for review</li>
              <li>Our team checks the listing</li>
              <li>Approved listings are published</li>
            </ol>
          </div>
          <Link
            to="/seller/login"
            className="block border-t pt-4 font-medium text-primary underline underline-offset-4"
          >
            Already have an Owner account? Sign in
          </Link>
        </aside>
      </div>
    </PublicLayout>
  );
}
