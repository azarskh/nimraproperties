import { OwnerAgenda } from "@/components/seller/OwnerAgenda";
import { ownerCurrentReview } from "@/lib/owner-portfolio";
import type { z } from "zod";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { SellerAccountShell } from "@/components/seller/SellerAccountShell";
import { StatusBadge } from "@/components/ui/status-badge";
import { WalkthroughPanel } from "@/components/property/WalkthroughPanel";
import { SellerAvailability, TermsSummary } from "@/components/property/ListingTerms";
import { Engagement } from "@/components/property/Engagement";
import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";

export const Route = createFileRoute("/seller/property/$propertyId")({ component: SellerProperty });
type Listing = Tables<"properties"> & {
  revision?: {
    status: string;
    remarks: string;
    stale: boolean;
    proposal: Record<string, unknown> | null;
  };
};
type RecordView = {
  id: string;
  applicationId: string | null;
  title: string;
  reference: string | null;
  status: string;
  locality: string;
  city: string;
  category: string;
  purpose: string;
  propertyType: string;
  price: number | null;
  description: string | null;
  carpet: number | null;
  builtup: number | null;
  photos: string[];
  details: Json;
  remarks: string | null;
  property: Listing | null;
};

function SellerProperty() {
  const { propertyId } = Route.useParams();
  const [section, setSection] = useState<"overview" | "activity" | "availability" | "services">(
    "overview",
  );
  const [version, reload] = useState(0);
  const [record, setRecord] = useState<RecordView | null>(null);
  const [ownerReview, setOwnerReview] = useState<z.infer<typeof ownerCurrentReview> | null>();
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || !active) return;
      const [listings, application] = await Promise.all([
        supabase.rpc("my_listings"),
        supabase
          .from("seller_applications")
          .select("*")
          .eq("id", propertyId)
          .eq("owner_user_id", user.id)
          .maybeSingle(),
      ]);
      if (!active) return;
      setLoading(false);
      if (listings.error || application.error) return void setFailed(true);
      const owned = ((listings.data ?? []) as unknown as Listing[]).find(
        (item) => item.id === propertyId,
      );
      let next: RecordView | null = null;
      if (owned)
        next = {
          id: owned.id,
          applicationId: owned.application_id,
          title: owned.title,
          reference: owned.ref_code,
          status: owned.status,
          locality: owned.locality,
          city: owned.city,
          category: owned.category,
          purpose: owned.purpose,
          propertyType: owned.property_type,
          price: owned.price,
          description: owned.description,
          carpet: owned.carpet_area,
          builtup: owned.builtup_area,
          photos: owned.photos ?? [],
          details: owned.listing_terms,
          remarks: owned.revision?.remarks ?? null,
          property: owned,
        };
      else if (application.data) {
        const a = application.data;
        const details =
          a.details && typeof a.details === "object" && !Array.isArray(a.details)
            ? (a.details as Record<string, Json | undefined>)
            : {};
        next = {
          id: a.id,
          applicationId: a.id,
          title: a.title,
          reference: a.ref_code,
          status: a.status === "converted" ? "approved" : a.status,
          locality: a.locality ?? "",
          city: a.city ?? "Pune",
          category: a.category,
          purpose: a.purpose,
          propertyType: a.property_type,
          price: a.expected_price,
          description: typeof details["description"] === "string" ? details["description"] : null,
          carpet: typeof details["carpet_area"] === "number" ? details["carpet_area"] : null,
          builtup: typeof details["builtup_area"] === "number" ? details["builtup_area"] : null,
          photos: a.photo_paths ?? [],
          details: a.details,
          remarks: a.admin_notes,
          property: null,
        };
      }
      setRecord(next);
      if (owned?.status === "draft") {
        const result = await supabase.rpc("my_current_property_review", { property: owned.id });
        if (active) {
          const parsed = ownerCurrentReview.safeParse(result.data);
          if (!result.error) setOwnerReview(parsed.success ? parsed.data : null);
        }
      }
      if (next?.photos.length) {
        const signed = await supabase.storage
          .from("property-photos")
          .createSignedUrls(next.photos, 1800);
        if (active)
          setUrls(
            Object.fromEntries(
              (signed.data ?? []).flatMap((item) =>
                item.path && item.signedUrl ? [[item.path, item.signedUrl]] : [],
              ),
            ),
          );
      }
    })();
    return () => {
      active = false;
    };
  }, [propertyId, version]);
  return (
    <SellerAccountShell>
      <Link to="/seller/my-properties" className="text-sm text-primary underline">
        ← My Properties
      </Link>
      {loading ? (
        <p className="mt-8">Loading property…</p>
      ) : failed ? (
        <p className="mt-8" role="alert">
          Property details could not be loaded.
        </p>
      ) : !record ? (
        <p className="mt-8 rounded-xl border p-6">
          This property is unavailable or does not belong to your account.
        </p>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs text-muted-foreground">
                {record.reference ?? "Property submission"}
              </p>
              <h1 className="mt-1 text-3xl font-semibold text-primary">{record.title}</h1>
              <p className="mt-2 text-muted-foreground">
                {record.locality}, {record.city}
              </p>
            </div>
            <StatusBadge status={record.status} />
          </div>
          {!record.property &&
            [
              "pending_review",
              "under_verification",
              "changes_requested",
              "awaiting_payment",
              "ready_to_publish",
            ].includes(record.status) && (
              <Link
                to="/request-service"
                search={{ property: record.id }}
                className="mt-3 inline-flex min-h-10 items-center rounded-lg border px-3 text-sm font-medium text-primary"
              >
                Request a service for this pending property
              </Link>
            )}
          {record.property && (
            <nav aria-label="Property sections" className="mt-4 flex flex-wrap gap-2">
              {(["overview", "activity", "availability", "services"] as const).map((key) => (
                <button
                  type="button"
                  key={key}
                  onClick={() => setSection(key)}
                  aria-pressed={section === key}
                  className="min-h-10 rounded-lg border px-3 text-sm font-medium capitalize aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                >
                  {key === "availability" ? "Visit availability" : key}
                </button>
              ))}
            </nav>
          )}
          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_18rem]">
            <div className="space-y-6">
              {section === "overview" && (
                <>
                  <section className="rounded-xl border bg-card p-5">
                    <h2 className="text-lg font-semibold text-primary">Photos</h2>
                    {record.photos.length ? (
                      <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        {record.photos.map((path, index) =>
                          urls[path] ? (
                            <img
                              key={path}
                              src={urls[path]}
                              alt={`${record.title}, photo ${index + 1}`}
                              className="aspect-[4/3] w-full rounded-lg object-cover"
                            />
                          ) : (
                            <div
                              key={path}
                              className="grid aspect-[4/3] place-items-center rounded-lg bg-secondary text-sm"
                            >
                              Photo unavailable
                            </div>
                          ),
                        )}
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-muted-foreground">No photos uploaded.</p>
                    )}
                  </section>
                  <section className="rounded-xl border bg-card p-5">
                    <h2 className="text-lg font-semibold text-primary">Property details</h2>
                    <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
                      {[
                        ["Category", record.category],
                        ["Purpose", record.purpose],
                        ["Type", record.propertyType],
                        [
                          "Expected price",
                          record.price == null
                            ? "—"
                            : `₹${Number(record.price).toLocaleString("en-IN")}`,
                        ],
                        ["Carpet area", record.carpet ? `${record.carpet} sq ft` : "—"],
                        ["Built-up area", record.builtup ? `${record.builtup} sq ft` : "—"],
                      ].map(([label, value]) => (
                        <div key={label}>
                          <dt className="text-muted-foreground">{label}</dt>
                          <dd className="mt-1 font-medium capitalize">{value}</dd>
                        </div>
                      ))}
                    </dl>
                    {record.description && (
                      <p className="mt-5 whitespace-pre-wrap text-sm">{record.description}</p>
                    )}
                    <div className="mt-5">
                      <TermsSummary data={record.property ?? record.details} />
                    </div>
                  </section>
                  {record.property && <WalkthroughPanel property={record.property.id} />}
                </>
              )}
              {record.property && section === "activity" && (
                <div className="space-y-4">
                  <Engagement id={record.property.id} cards />
                  <OwnerAgenda property={record.property.id} />
                </div>
              )}
              {record.property && section === "availability" && (
                <section className="rounded-xl border bg-card p-5">
                  <h2 className="font-semibold text-primary">Availability preferences</h2>
                  <SellerAvailability
                    key={record.property.updated_at}
                    property={record.property}
                    refresh={async () => {
                      reload((current) => current + 1);
                    }}
                  />
                </section>
              )}
              {record.property && section === "services" && (
                <section className="rounded-xl border bg-card p-5">
                  <h2 className="font-semibold text-primary">Services for this property</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Request help with photography, listing preparation or maintenance.
                  </p>
                  {["published", "draft"].includes(record.property.status) ? (
                    <Link
                      to="/request-service"
                      search={{ property: record.property.id }}
                      className="mt-3 inline-flex min-h-10 items-center text-sm font-medium text-primary underline"
                    >
                      Request a service for this property
                    </Link>
                  ) : (
                    <Link
                      to="/seller/assistance"
                      className="mt-3 inline-flex min-h-10 items-center text-sm font-medium text-primary underline"
                    >
                      Explore Owner services
                    </Link>
                  )}
                  <Link
                    to="/seller/photoshoots"
                    className="ml-3 inline-flex min-h-10 items-center text-sm font-medium text-primary underline"
                  >
                    Photoshoots
                  </Link>
                </section>
              )}
            </div>
            <aside className="space-y-4">
              <section className="rounded-xl border bg-card p-5">
                <h2 className="font-semibold text-primary">Review status</h2>
                <p className="mt-3">
                  <StatusBadge status={record.property?.revision?.status ?? record.status} />
                </p>
                {record.remarks && (
                  <p className="mt-3 rounded-md bg-secondary p-3 text-sm">
                    <strong>Team feedback:</strong> {record.remarks}
                  </p>
                )}
                {record.property?.revision?.stale && (
                  <p className="mt-3 text-sm">
                    The live listing has changed. Start a new edit from its latest version.
                  </p>
                )}
                {record.status === "draft" &&
                  ownerReview &&
                  (ownerReview.available ? (
                    <Link
                      to="/listing-review/$reviewId"
                      params={{ reviewId: ownerReview.id }}
                      className="mt-4 inline-block rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
                    >
                      {ownerReview.status === "awaiting_owner"
                        ? "Edit and submit draft"
                        : "View submitted review"}
                    </Link>
                  ) : (
                    <p className="mt-3 text-sm">
                      Ask Nimra to update the existing draft review before you edit it.
                    </p>
                  ))}
                {record.property &&
                  (record.status !== "draft" || ownerReview === null) &&
                  record.property.revision?.status !== "pending_review" && (
                    <a
                      href={`/seller/dashboard?edit=${record.id}`}
                      className="mt-4 inline-block rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
                    >
                      Edit Property
                    </a>
                  )}
                {!record.property && record.status === "changes_requested" && (
                  <a
                    href={`/seller/dashboard?editApp=${record.applicationId}`}
                    className="mt-4 inline-block rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
                  >
                    Edit application
                  </a>
                )}
              </section>
            </aside>
          </div>
        </>
      )}
    </SellerAccountShell>
  );
}
