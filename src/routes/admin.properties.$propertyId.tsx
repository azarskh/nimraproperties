import {
  listingPublicationWorkflow,
  listingOriginLabel,
  publicationBlocker,
  type ListingWorkflow,
} from "@/lib/admin-listing-workflow";
import { AdminListingTermsAttestation } from "@/components/admin/AdminListingTermsAttestation";
import { OwnerListingAcknowledgement } from "@/components/admin/OwnerListingAcknowledgement";
import { AdminTermsAudit } from "@/components/admin/AdminTermsAudit";
import { AdminDocumentVerification } from "@/components/admin/AdminDocumentVerification";
import { ConciergeListingReview } from "@/components/admin/ConciergeListingReview";
import { Engagement } from "@/components/property/Engagement";
import { WalkthroughPanel } from "@/components/property/WalkthroughPanel";
import { TermsSummary } from "@/components/property/ListingTerms";
import { PropertyEditor } from "@/components/property/PropertyEditor";
import { AmenityDisplay } from "@/components/property/AmenityDisplay";
import { parsePhotoMetadata } from "@/lib/property-listing";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ImageOff, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { AdminShell } from "@/components/admin/AdminShell";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export const Route = createFileRoute("/admin/properties/$propertyId")({
  head: () => ({ meta: [{ title: "Property details | Nimra Properties" }] }),
  component: PropertyDetail,
});

function PropertyDetail() {
  const { propertyId } = Route.useParams();
  const [termsRefresh, setTermsRefresh] = useState(0);
  const [workflow, setWorkflow] = useState<ListingWorkflow | null>(null);
  const termsReady = workflow?.terms_ready ?? null;
  const [property, setProperty] = useState<Tables<"properties"> | null>(null);
  const [photoUrls, setPhotoUrls] = useState<{ path: string; url: string }[]>([]);
  const [distance, setDistance] = useState<{
    distance_km: number;
    invalidated_at: string | null;
    verified_at: string;
  } | null>(null);
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState<Tables<"activity_logs">[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [requests, setRequests] = useState<
    { id: string; request_type: string; reason: string; created_at: string }[]
  >([]);
  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("properties")
      .select("*")
      .eq("id", propertyId)
      .maybeSingle();
    if (error) toast.error("Could not load property details.");
    setProperty(data);
    setWorkflow(null);
    if (data && !data.deleted_at) setWorkflow(await listingPublicationWorkflow(propertyId));
    const verified = await supabase
      .from("verified_property_distances" as never)
      .select("distance_km,invalidated_at,verified_at")
      .eq("property_id", propertyId)
      .maybeSingle();
    setDistance((verified.data ?? null) as typeof distance);
    const pending = await supabase
      .from("property_status_requests" as never)
      .select("id,request_type,reason,created_at")
      .eq("property_id", propertyId)
      .eq("status", "pending");
    setRequests((pending.data ?? []) as typeof requests);
    const logs = await supabase
      .from("activity_logs")
      .select("*")
      .eq("entity_type", "properties")
      .eq("entity_id", propertyId)
      .order("created_at", { ascending: false })
      .limit(30);
    if (logs.error) toast.error("Could not load history.");
    setHistory(logs.data ?? []);
    if (data?.photos?.length) {
      const { data: signed, error: photoError } = await supabase.storage
        .from("property-photos")
        .createSignedUrls(data.photos, 3600);
      if (photoError) toast.error("Could not load property photos.");
      setPhotoUrls(
        (signed ?? []).flatMap((photo) =>
          photo.path && photo.signedUrl ? [{ path: photo.path, url: photo.signedUrl }] : [],
        ),
      );
    } else {
      setPhotoUrls([]);
    }
    setLoading(false);
  }, [propertyId]);
  useEffect(() => {
    void load();
  }, [load]);
  async function change(status: string, trash = false) {
    if (!property || busy) return;
    if (
      status === "published" &&
      property.status !== "published" &&
      publicationBlocker(workflow, Number(property.price))
    ) {
      toast.error(
        publicationBlocker(workflow, Number(property.price)) ??
          "Publication readiness unavailable.",
      );
      return;
    }
    if (
      !window.confirm(
        trash
          ? "Move this property to trash? It will be hidden from buyers. You can restore it as a draft."
          : status === "published" && workflow?.review_has_changes
            ? "Confirm you have reviewed the Owner’s before/after changes, current saved details and media. Publish this property now?"
            : "Change this listing to " + status + "?",
      )
    )
      return;
    setBusy(true);
    const { error } = await supabase
      .from("properties")
      .update({ status, deleted_at: trash ? new Date().toISOString() : null })
      .eq("id", property.id)
      .eq("updated_at", property.updated_at)
      .select("id")
      .single();
    if (error)
      toast.error(
        error.message.startsWith("Obtain approval") ||
          error.message.startsWith("Review the Owner correction") ||
          error.message.startsWith("Set an asking price")
          ? error.message
          : "Status change failed. Refresh and try again.",
      );
    else {
      toast.success("Listing status updated.");
      await load();
    }
    setBusy(false);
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
  if (editing)
    return (
      <AdminShell>
        <PropertyEditor
          key={property.id}
          listing={property}
          urls={photoUrls}
          adminTools
          close={() => {
            setEditing(false);
            void load();
          }}
          saved={() => {
            setEditing(false);
            void load();
          }}
        />
      </AdminShell>
    );
  const metadata = parsePhotoMetadata(property.photo_metadata, property.photos);
  const fields: [string, string][] = [
    ["Category", property.category],
    ["Purpose", property.purpose],
    ["Property type", property.property_type],
    [
      "Negotiated price",
      property.negotiated_price == null
        ? "Not provided"
        : "₹" + property.negotiated_price.toLocaleString("en-IN"),
    ],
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
            {property.source_type === "manual_entry" ? "Nimra managed" : "Owner submission"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={property.deleted_at ? "archived" : property.status} />
          {!property.deleted_at && (
            <Button disabled={busy} onClick={() => setEditing(true)}>
              Edit property
            </Button>
          )}
        </div>
      </header>
      {property.status === "draft" && !property.deleted_at && (
        <section className="mt-4 space-y-3 rounded-xl border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">
            {workflow ? listingOriginLabel(workflow.origin) : "Checking listing source"}
          </p>
          <h2 className="font-semibold text-primary">Review and publish</h2>
          <p className="text-sm text-muted-foreground">
            {workflow?.origin === "owner_submitted"
              ? "The Owner submitted this application themselves. Verify the details and media, then publish when ready. No second Owner review is required."
              : "Check the listing details and media. The private Owner review link is optional if genuine terms consent is already recorded."}
          </p>
          {workflow?.review_has_changes && (
            <p className="text-sm text-muted-foreground">
              Owner updates are saved in this draft.{" "}
              <a className="font-medium text-primary underline" href="#owner-review">
                Review the before/after changes
              </a>{" "}
              before publishing.
            </p>
          )}
          <p role="status" className="text-sm">
            {publicationBlocker(workflow, Number(property.price)) ||
              "Ready for your final review. Owner consent is recorded."}
          </p>
          <Button
            type="button"
            disabled={busy || Boolean(publicationBlocker(workflow, Number(property.price)))}
            onClick={() => void change("published")}
          >
            {busy ? "Publishing…" : "Publish property"}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => void load()}>
            Refresh publication status
          </Button>
        </section>
      )}
      {property.status === "draft" &&
        !property.deleted_at &&
        workflow &&
        (!termsReady || workflow.review_unresolved) && (
          <AdminListingTermsAttestation
            property={propertyId}
            onRecorded={() => {
              void load();
              setTermsRefresh((n) => n + 1);
            }}
          />
        )}
      {property.status === "draft" &&
        !property.deleted_at &&
        property.seller_contact_id &&
        workflow &&
        (workflow.origin !== "owner_submitted" || workflow.review_has_changes || !termsReady) && (
          <ConciergeListingReview
            key={property.id}
            property={property.id}
            phone={property.owner_phone}
            onRefresh={load}
          />
        )}
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_300px]">
        <section className="space-y-6 rounded-xl border bg-card p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-primary">Property media</h2>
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
                  <span className="text-xs">
                    {metadata.find((m) => m.path === photo.path)?.category}
                  </span>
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
          <WalkthroughPanel property={property.id} admin readOnly />
          <h2 className="text-lg font-semibold text-primary">Property details</h2>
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
          <TermsSummary data={property} />
          <AdminDocumentVerification property={property.id} />
          <section className="space-y-1 border-t pt-4">
            <h2 className="font-semibold text-primary">Visit distance</h2>
            <p className="text-sm text-muted-foreground">
              {distance && !distance.invalidated_at
                ? distance.distance_km + " km verified from Nimra's configured landmark"
                : distance?.invalidated_at
                  ? "Verification outdated. Recheck in Edit property."
                  : "Not yet verified. Add a distance in Edit property."}
            </p>
          </section>
          <AmenityDisplay selected={property.amenities} />
          <h2 className="font-semibold">Recent activity</h2>
          {history.map((h) => {
            const d = h.details as { fields?: string[]; from?: string; to?: string } | null;
            return (
              <article key={h.id} className="border-t pt-2 text-sm">
                <strong>{h.action.replaceAll("_", " ")}</strong> {d?.to && d.from + " → " + d.to}
                <p>{d?.fields?.join(", ").replaceAll("_", " ")}</p>
                <p className="break-words text-muted-foreground">
                  {h.actor_email ?? "System"} ·{" "}
                  {new Date(h.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
                </p>
              </article>
            );
          })}
        </section>
        <aside className="h-fit rounded-xl border bg-card p-5">
          <h2 className="text-lg font-semibold text-primary">Manage listing</h2>
          <Engagement id={property.id} cards />
          {requests.map((r) => (
            <section key={r.id} className="mt-3 rounded-md bg-secondary p-3 text-sm">
              <strong>Owner request · {r.request_type.replaceAll("_", " ")}</strong>
              <p>{r.reason}</p>
              <div className="mt-2 flex gap-2">
                {["approved", "rejected"].map((decision) => (
                  <Button
                    key={decision}
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={async () => {
                      const call = supabase.rpc as unknown as (
                        name: string,
                        args: Record<string, string>,
                      ) => Promise<{ error: { message: string } | null }>;
                      setBusy(true);
                      const { error } = await call("review_property_status", {
                        rid: r.id,
                        decision,
                        note: "Reviewed in admin workspace",
                      });
                      setBusy(false);
                      if (error) toast.error("Unable to review this request.");
                      else {
                        toast.success("Request reviewed.");
                        await load();
                      }
                    }}
                  >
                    {decision === "approved" ? "Approve" : "Reject"}
                  </Button>
                ))}
              </div>
            </section>
          ))}
          <div className="mt-4 grid gap-2">
            {property.deleted_at ? (
              <Button disabled={busy} onClick={() => change("draft")}>
                Restore as draft
              </Button>
            ) : (
              <>
                <details className="rounded-md border p-3">
                  <summary className="cursor-pointer font-medium">More actions</summary>
                  <div className="mt-3 grid gap-2">
                    {Object.entries({
                      draft: property.status === "published" ? "Unpublish" : "Return to draft",
                      published: "Publish property",
                      sold: "Mark sold",
                      rented: "Mark rented",
                      archived: "Archive",
                    })
                      .filter(
                        ([status]) =>
                          status !== property.status &&
                          !(status === "published" && property.status === "draft") &&
                          (property.status !== "archived" || status === "draft") &&
                          (status !== "rented" || property.purpose !== "sell") &&
                          (status !== "sold" || property.purpose === "sell"),
                      )
                      .map(([status, label]) => (
                        <Button
                          variant="outline"
                          disabled={
                            busy ||
                            (status === "published" &&
                              Boolean(publicationBlocker(workflow, Number(property.price))))
                          }
                          key={status}
                          onClick={() => change(status)}
                        >
                          {label}
                        </Button>
                      ))}
                  </div>
                </details>
              </>
            )}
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
                  Owner account and contact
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

      <AdminTermsAudit key={termsRefresh} recordKind="property" recordId={propertyId} />
      <OwnerListingAcknowledgement
        recordKind="property"
        recordId={propertyId}
        ownerUserId={property.seller_user_id}
        ownerContactId={property.seller_contact_id}
        title={property.title}
        reference={property.ref_code}
        status={property.status}
        deleted={!!property.deleted_at}
        relatedApplicationId={property.application_id}
      />
    </AdminShell>
  );
}
