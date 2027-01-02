import {
  listingApplicationOrigins,
  listingOriginLabel,
  type ListingOrigin,
} from "@/lib/admin-listing-workflow";
import { OwnerListingAcknowledgement } from "@/components/admin/OwnerListingAcknowledgement";
import { AdminTermsAudit } from "@/components/admin/AdminTermsAudit";
import { areaError, readTerms, termsPayload } from "@/lib/listing-terms";
import { TermsSummary } from "@/components/property/ListingTerms";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, Eye, LoaderCircle, X } from "lucide-react";
import { toast } from "sonner";
import { AdminShell } from "@/components/admin/AdminShell";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { AmenityDisplay } from "@/components/property/AmenityDisplay";
import { PhotoPreviewGrid } from "@/components/property/PhotoPreviewGrid";
import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import { propertyDetailFieldCopy } from "@/lib/property-detail-field";
import { parsePhotoMetadata, type PhotoCategory } from "@/lib/property-listing";

export const Route = createFileRoute("/admin/applications/$applicationId")({
  head: () => ({ meta: [{ title: "Application details | Nimra Properties" }] }),
  component: ApplicationDetail,
});

type Application = Tables<"seller_applications">;
type Detail = {
  description?: string;
  address?: string;
  project_name?: string;
  carpet_area?: number | string | null;
  bhk?: string;
  [key: string]: Json | undefined;
};

function ApplicationDetail() {
  const { applicationId } = Route.useParams();
  const navigate = useNavigate();
  const [application, setApplication] = useState<Application | null>(null);
  const [origin, setOrigin] = useState<ListingOrigin>();
  const [photoUrls, setPhotoUrls] = useState<{ path: string; url: string }[]>([]);
  const [photoCategories, setPhotoCategories] = useState<Record<string, PhotoCategory>>({});
  const [removedPhotoPaths, setRemovedPhotoPaths] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [negotiated, setNegotiated] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("seller_applications")
      .select("*")
      .eq("id", applicationId)
      .maybeSingle();
    if (error) toast.error("Could not load this application.");
    setRemovedPhotoPaths([]);
    setApplication(data);
    setOrigin(undefined);
    if (data) setOrigin((await listingApplicationOrigins([data.id]))[data.id]);
    setNote(data?.admin_notes ?? "");
    if (data?.photo_paths?.length) {
      const { data: signed, error: photoError } = await supabase.storage
        .from("property-photos")
        .createSignedUrls(data.photo_paths, 3600);
      if (photoError) toast.error("Could not load application photos.");
      setPhotoUrls(
        data.photo_paths.map((path) => ({
          path,
          url: signed?.find((p) => p.path === path)?.signedUrl ?? "",
        })),
      );
      if (signed?.some((p) => !p.signedUrl))
        toast.error("Some previews are unavailable. Their files have been kept.");
      const detailValues = (data.details ?? {}) as Detail;
      setPhotoCategories(
        Object.fromEntries(
          parsePhotoMetadata(detailValues["photo_metadata"], data.photo_paths).map((photo) => [
            photo.path,
            photo.category,
          ]),
        ),
      );
    } else {
      setPhotoUrls([]);
      setPhotoCategories({});
    }
    setLoading(false);
  }, [applicationId]);
  useEffect(() => {
    void load();
  }, [load]);

  function pendingPhotos() {
    if (!application) return false;
    const prior = parsePhotoMetadata(
      (application.details as Detail | null)?.["photo_metadata"],
      application.photo_paths ?? [],
    );
    const changed =
      prior.length !== photoUrls.length ||
      prior.some((p, i) => p.path !== photoUrls[i]?.path || p.category !== photoCategories[p.path]);
    if (changed) toast.error("Save photo changes before continuing.");
    return changed;
  }
  async function updateStatus(status: string) {
    if (!application || pendingPhotos()) return;
    setBusy(true);
    const { error } = await supabase
      .from("seller_applications")
      .update({ status, admin_notes: note })
      .eq("id", application.id);
    setBusy(false);
    if (error) {
      toast.error("Could not update the application.");
      return;
    }
    toast.success(
      status === "ready_to_publish"
        ? "Application approved."
        : `Application marked ${status.replaceAll("_", " ")}.`,
    );
    await load();
  }

  async function createDraft() {
    if (!application || pendingPhotos()) return;
    if (application.property_id) {
      toast.error("This application already has a property record.");
      return;
    }
    setBusy(true);
    const details = (application.details ?? {}) as Detail;
    const invalid = areaError(readTerms(details), application.category, details.carpet_area);
    if (invalid) {
      setBusy(false);
      return void toast.error(invalid);
    }
    const slugBase =
      application.title
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 80) || "property";
    const { data: property, error } = await supabase
      .from("properties")
      .insert({
        title: application.title,
        slug: `${slugBase}-${application.id.slice(0, 8)}`,
        category: application.category as "residential" | "commercial" | "plot",
        purpose: application.purpose as "sell" | "rent" | "lease",
        property_type: application.property_type,
        description: details.description ?? null,
        city: application.city || "Pune",
        locality: application.locality ?? "",
        address: details.address ?? null,
        project_name: details.project_name ?? null,
        carpet_area:
          details.carpet_area == null || details.carpet_area === ""
            ? null
            : Number(details.carpet_area),
        bhk: details.bhk ?? null,
        price: application.expected_price ?? 0,
        negotiated_price: negotiated ? Number(negotiated) : null,
        ...termsPayload(readTerms(details), application.category, application.purpose),
        photos: application.photo_paths ?? [],
        photo_metadata: parsePhotoMetadata(
          details["photo_metadata"],
          application.photo_paths ?? [],
        ).map((photo, position) => ({
          ...photo,
          category: photoCategories[photo.path] ?? photo.category,
          position,
          is_cover: position === 0,
        })),
        amenities: Array.isArray(details["amenities"])
          ? details["amenities"].filter((item): item is string => typeof item === "string")
          : [],
        owner_name: application.owner_name,
        owner_phone: application.owner_phone,
        owner_email: application.owner_email,
        seller_user_id: application.owner_user_id,
        seller_contact_id: application.seller_contact_id,
        application_id: application.id,
        status: "draft",
      })
      .select("id")
      .single();
    if (error || !property) {
      setBusy(false);
      toast.error(error?.message ?? "Could not create the property draft.");
      return;
    }
    const { error: linkError } = await supabase
      .from("seller_applications")
      .update({ status: "converted", property_id: property.id })
      .eq("id", application.id);
    setBusy(false);
    if (linkError) {
      toast.error("Draft created, but the application link could not be updated.");
      await load();
      return;
    }
    toast.success("Property draft created. Publish it from Properties when ready.");
    await navigate({ to: "/admin/properties/$propertyId", params: { propertyId: property.id } });
  }

  async function savePhotoCategories() {
    if (!application) return;
    setBusy(true);
    const details = (application.details ?? {}) as Record<string, Json>;
    const orderedPaths = photoUrls.map((photo) => photo.path);
    const photo_metadata = parsePhotoMetadata(null, orderedPaths).map((photo, position) => ({
      ...photo,
      category: photoCategories[photo.path] ?? "Other",
      position,
      is_cover: position === 0,
    }));
    const { error } = await supabase
      .from("seller_applications")
      .update({ photo_paths: orderedPaths, details: { ...details, photo_metadata } })
      .eq("id", application.id)
      .eq("updated_at", application.updated_at)
      .is("property_id", null)
      .select("id")
      .single();
    setBusy(false);
    if (error) toast.error("Could not save photos. Refresh the application before retrying.");
    else {
      if (removedPhotoPaths.length) {
        const { error: storageError } = await supabase.storage
          .from("property-photos")
          .remove(removedPhotoPaths);
        if (storageError)
          toast.error("Changes were saved, but one or more removed files could not be deleted.");
        setRemovedPhotoPaths([]);
      }
      toast.success("Photo categories saved.");
      await load();
    }
  }

  if (loading)
    return (
      <AdminShell>
        <p className="text-sm text-muted-foreground">Loading application…</p>
      </AdminShell>
    );
  if (!application)
    return (
      <AdminShell>
        <Link to="/admin/applications" className="inline-flex items-center text-sm text-primary">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to applications
        </Link>
        <p className="mt-6">Application not found.</p>
      </AdminShell>
    );

  const details = (application.details ?? {}) as Detail;
  const submittedAmenities = Array.isArray(details["amenities"])
    ? details["amenities"].filter((item): item is string => typeof item === "string")
    : [];
  const fields: [string, string][] = [
    ["Category", application.category],
    ["Purpose", application.purpose],
    ["Property type", application.property_type],
    ["Locality", [application.locality, application.city].filter(Boolean).join(", ")],
    [
      "Expected price",
      application.expected_price == null
        ? "Not provided"
        : `₹${Number(application.expected_price).toLocaleString("en-IN")}`,
    ],
    ["Carpet area", details.carpet_area ? `${details.carpet_area} sq ft` : "Not provided"],
    [propertyDetailFieldCopy(application.category).label, details.bhk || "Not provided"],
    ["Address", details.address || "Not provided"],
    ["Description", details.description || "Not provided"],
  ];

  return (
    <AdminShell>
      <Link
        to="/admin/applications"
        className="inline-flex min-h-10 items-center text-sm font-medium text-primary hover:underline"
      >
        <ArrowLeft className="mr-2 h-4 w-4" />
        All applications
      </Link>
      <header className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-gold">
            {application.ref_code || "Seller submission"}
          </p>
          <h1 className="mt-1 text-3xl font-semibold text-primary">{application.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Submitted {new Date(application.created_at).toLocaleDateString()} ·{" "}
            {application.owner_name}
          </p>
        </div>
        <StatusBadge status={application.status} />
      </header>
      <div className="mt-4 rounded-xl border bg-card p-4 text-sm">
        <p className="font-semibold text-primary">{listingOriginLabel(origin)}</p>
        <p className="mt-1 text-muted-foreground">
          {origin === "owner_submitted"
            ? "The Owner submitted this application themselves. Verify their details and photos, approve the application, create a property draft and publish. No second private review is required if recorded terms consent is valid."
            : "Verify this application and the Owner’s authority to list. A private draft review is optional; genuine terms consent is required before publication."}
        </p>
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_340px]">
        <section className="space-y-6">
          <div className="rounded-xl border bg-card p-5">
            <h2 className="text-lg font-semibold text-primary">Property submission</h2>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              {fields.map(([label, value]) => (
                <div key={label} className="rounded-lg bg-secondary/50 p-3">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-1 whitespace-pre-wrap break-words text-sm">
                    {value || "Not provided"}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <TermsSummary data={details} />
          {submittedAmenities.length > 0 && (
            <div className="rounded-xl border bg-card p-5">
              <h2 className="mb-3 text-lg font-semibold text-primary">Submitted amenities</h2>
              <AmenityDisplay selected={submittedAmenities} />
            </div>
          )}
          <div className="rounded-xl border bg-card p-5">
            <h2 className="text-lg font-semibold text-primary">Uploaded photos</h2>
            {photoUrls.length || removedPhotoPaths.length ? (
              <>
                <div className="mt-4">
                  <PhotoPreviewGrid
                    photos={photoUrls.map((photo, index) => ({
                      id: photo.path,
                      name: `Submission photo ${index + 1}`,
                      src: photo.url,
                      category: photoCategories[photo.path] ?? "Other",
                    }))}
                    onCategoryChange={(path, category) =>
                      setPhotoCategories((current) => ({ ...current, [path]: category }))
                    }
                    onMove={(path, direction) =>
                      setPhotoUrls((current) => {
                        const from = current.findIndex((photo) => photo.path === path);
                        const to = from + direction;
                        if (from < 0 || to < 0 || to >= current.length) return current;
                        const next = [...current];
                        [next[from], next[to]] = [next[to]!, next[from]!];
                        return next;
                      })
                    }
                    onRemove={(path) => {
                      setPhotoUrls((current) => current.filter((photo) => photo.path !== path));
                      setRemovedPhotoPaths((current) => [...current, path]);
                      setPhotoCategories((current) => {
                        const next = { ...current };
                        delete next[path];
                        return next;
                      });
                    }}
                  />
                </div>
                <Button
                  className="mt-4"
                  variant="outline"
                  disabled={busy || !!application.property_id}
                  onClick={() => void savePhotoCategories()}
                >
                  Save photo changes
                </Button>
              </>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">No photos were included.</p>
            )}
          </div>
          <div className="rounded-xl border bg-card p-5">
            <h2 className="text-lg font-semibold text-primary">Seller contact</h2>
            <div className="mt-3 space-y-2 text-sm">
              <p>{application.owner_name}</p>
              <a className="block text-primary underline" href={`tel:${application.owner_phone}`}>
                {application.owner_phone}
              </a>
              <a
                className="block break-all text-primary underline"
                href={`mailto:${application.owner_email}`}
              >
                {application.owner_email || "No email provided"}
              </a>
              {application.seller_contact_id && (
                <Link
                  to="/admin/sellers/$sellerId"
                  params={{ sellerId: application.seller_contact_id }}
                  className="inline-block pt-2 font-medium text-primary underline-offset-4 hover:underline"
                >
                  Open seller contact
                </Link>
              )}
            </div>
          </div>
        </section>
        <aside className="h-fit rounded-xl border bg-card p-5">
          <h2 className="text-lg font-semibold text-primary">Review decision</h2>
          <label htmlFor="admin-note" className="mt-4 block text-sm font-medium">
            Note for this application
          </label>
          <Textarea
            id="admin-note"
            className="mt-2"
            rows={4}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Add guidance before requesting changes or rejecting."
          />
          <div className="mt-4 grid gap-2">
            {["pending_review", "under_verification", "changes_requested"].includes(
              application.status,
            ) && (
              <>
                <Button disabled={busy} onClick={() => void updateStatus("ready_to_publish")}>
                  <Check className="mr-2 h-4 w-4" />
                  Approve application
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => void updateStatus("changes_requested")}
                >
                  <Eye className="mr-2 h-4 w-4" />
                  Request changes
                </Button>
                <Button
                  variant="destructive"
                  disabled={busy}
                  onClick={() => void updateStatus("rejected")}
                >
                  <X className="mr-2 h-4 w-4" />
                  Reject application
                </Button>
              </>
            )}
            {application.status === "ready_to_publish" && (
              <>
                <label className="text-sm font-medium">
                  Negotiated price (₹) · Admin only
                  <input
                    className="mt-1 w-full rounded-md border bg-card p-2"
                    type="number"
                    min="0"
                    value={negotiated}
                    onChange={(e) => setNegotiated(e.target.value)}
                  />
                </label>
                <Button
                  disabled={busy || Number(negotiated) < 0}
                  onClick={() => void createDraft()}
                >
                  {busy && <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />}Create property
                  draft
                </Button>
              </>
            )}
            {application.status === "converted" && application.property_id && (
              <Button asChild variant="outline">
                <Link
                  to="/admin/properties/$propertyId"
                  params={{ propertyId: application.property_id }}
                >
                  Open linked property
                </Link>
              </Button>
            )}
          </div>
        </aside>
      </div>
      <AdminTermsAudit recordKind="property_application" recordId={applicationId} />
      <OwnerListingAcknowledgement
        recordKind="property_application"
        recordId={applicationId}
        ownerUserId={application.owner_user_id}
        ownerContactId={application.seller_contact_id}
        title={application.title}
        reference={application.ref_code}
        status={application.status}
        linkedPropertyId={application.property_id}
      />
    </AdminShell>
  );
}
