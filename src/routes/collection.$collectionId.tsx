import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { PublicLayout } from "@/components/public/PublicLayout";
import { ConciergeVisitForm } from "@/components/concierge/ConciergeVisitForm";
import { ConciergeVisitSchedule } from "@/components/concierge/ConciergeVisitSchedule";
import { VisitFeedback } from "@/components/concierge/VisitFeedback";
import { SaveHeart } from "@/components/public/Saved";
import { PropertyPhotoPlaceholder } from "@/components/public/PropertyPhotoPlaceholder";
import {
  RepresentativePhotoLabel,
  isRepresentativePhoto,
} from "@/components/public/RepresentativePhotoLabel";
import { supabase } from "@/integrations/supabase/client";
import { listPublicProperties, type PublicProperty } from "@/lib/public.functions";
import { conciergeVisit, requirementSecret } from "@/lib/concierge";
import { StatusBadge } from "@/components/ui/status-badge";
import { visualPreview, visualPreviewNotice } from "@/lib/visual-preview";

const property = z.object({
  id: z.string().uuid().nullable(),
  title: z.string(),
  slug: z.string().nullable(),
  price: z.number().nullable(),
  locality: z.string().nullable(),
  property_type: z.string().nullable(),
  bhk: z.string().nullable(),
  available: z.boolean(),
});
const schema = z.object({
  reference: z.string(),
  requirement_id: z.string().uuid(),
  status: z.string(),
  properties: property.array(),
  latest_visit: conciergeVisit.nullable(),
  visits: conciergeVisit.array().optional(),
});
const inr = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
  style: "currency",
  currency: "INR",
});

export const Route = createFileRoute("/collection/$collectionId")({
  validateSearch: (search): { from?: string } => {
    const from = z.string().uuid().safeParse(search["from"]);
    return from.success ? { from: from.data } : {};
  },
  head: () => ({
    meta: [
      { title: "Your curated collection | Nimra Properties" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: Collection,
});

function Collection() {
  const { collectionId } = Route.useParams();
  const { from } = Route.useSearch();
  const [record, setRecord] = useState<z.infer<typeof schema> | null>();
  const [photos, setPhotos] = useState<PublicProperty[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [ids, select] = useState<string[]>([]);
  const [version, reload] = useState(0);
  const [compare, setCompare] = useState(false);
  useEffect(() => {
    if (visualPreview || !z.string().uuid().safeParse(collectionId).success) return;
    let active = true;
    const candidate = window.location.hash.slice(1);
    const scoped = /^[0-9a-f]{64}$/.test(candidate) ? candidate : null;
    const access = from ? requirementSecret(from) : null;
    setToken(scoped);
    setSecret(access);
    setRecord(undefined);
    void Promise.resolve(
      supabase.rpc("open_concierge_collection", {
        collection: collectionId,
        token: scoped,
        access_secret: access,
      }),
    )
      .then(async ({ data }) => {
        if (!active) return;
        const result = schema.safeParse(data);
        if (!result.success) {
          setRecord(null);
          return;
        }
        setRecord(result.data);
        const available = result.data.properties.flatMap((item) => (item.id ? [item.id] : []));
        select((previous) => previous.filter((id) => available.includes(id)));
        if (available.length) {
          const { items } = await listPublicProperties({ data: { ids: available, pageSize: 12 } });
          if (active) setPhotos(items);
        }
      })
      .catch(() => {
        if (active) setRecord(null);
      });
    return () => {
      active = false;
    };
  }, [collectionId, from, version]);
  const visits = record?.visits ?? (record?.latest_visit ? [record.latest_visit] : []);
  const activeCount = visits.filter(
    (v) => !["completed", "cancelled", "no_show"].includes(v.status),
  ).length;
  const maxSelect = Math.max(0, 3 - activeCount);
  const pending = maxSelect === 0;

  return (
    <PublicLayout>
      <main className="mx-auto max-w-4xl space-y-5 px-4 py-8">
        <h1 className="text-3xl font-semibold text-primary">Your curated properties</h1>
        {visualPreview ? (
          <p>{visualPreviewNotice}</p>
        ) : record === null || !z.string().uuid().safeParse(collectionId).success ? (
          <p role="alert">
            This collection is unavailable or has expired. Open the latest link from Nimra, or go
            back to your property request.
          </p>
        ) : record === undefined ? (
          <p role="status">Loading your collection…</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {record.reference} · Select up to three available properties for a free guided visit.
            </p>
            <ul className="grid gap-3 sm:grid-cols-2">
              {record.properties.map((item, index) => {
                const listing = photos.find((photo) => photo.id === item.id);
                const image = listing?.photo_urls[0];
                const picked = item.id !== null && ids.includes(item.id);
                return (
                  <li key={item.id ?? index} className="overflow-hidden rounded-xl border bg-card">
                    {image ? (
                      <div className="relative">
                        <img
                          src={image}
                          alt={
                            isRepresentativePhoto(listing?.photos[0])
                              ? "Representative image, not actual property"
                              : ""
                          }
                          loading="lazy"
                          className="aspect-[16/9] w-full object-cover"
                        />
                        <RepresentativePhotoLabel path={listing?.photos[0]} />
                      </div>
                    ) : listing && item.available ? (
                      <div className="aspect-[16/9]">
                        <PropertyPhotoPlaceholder property={listing} />
                      </div>
                    ) : null}
                    <div className="space-y-2 p-4">
                      <h2 className="font-semibold text-primary">
                        {item.slug ? (
                          <Link
                            to="/properties/$slug"
                            params={{ slug: item.slug }}
                            className="underline"
                          >
                            {item.title}
                          </Link>
                        ) : (
                          item.title
                        )}
                      </h2>
                      {item.available && item.id ? (
                        <>
                          <p className="text-sm">
                            {[item.locality, item.property_type, item.bhk]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                          <p className="font-medium">
                            {item.price && item.price > 0
                              ? inr.format(item.price)
                              : "Price to be confirmed"}
                          </p>
                          <div className="flex items-center justify-between gap-2">
                            <label className="inline-flex min-h-10 items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={picked}
                                disabled={!!pending || (!picked && ids.length >= maxSelect)}
                                onChange={(event) => {
                                  if (!item.id) return;
                                  const id = item.id;
                                  select((current) =>
                                    event.target.checked && current.length < maxSelect
                                      ? [...current, id]
                                      : current.filter((selected) => selected !== id),
                                  );
                                }}
                              />
                              Select for visit
                            </label>
                            <SaveHeart id={item.id} />
                          </div>
                        </>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          No longer available. Nimra can help find an alternative.
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            {visits.map((visit) => (
              <section key={visit.id} className="space-y-3 rounded-lg border p-4">
                <h2 className="font-semibold">
                  {visit.reference} <StatusBadge status={visit.status} />
                </h2>
                <ConciergeVisitSchedule
                  appointment={visit.id}
                  token={token}
                  secret={secret}
                  onChanged={() => reload((current) => current + 1)}
                />
                {visit.status === "completed" && (
                  <VisitFeedback appointment={visit.id} token={token} secret={secret} />
                )}
              </section>
            ))}
            {!pending && ids.length > 0 && (
              <>
                <p role="status" className="text-sm">
                  {ids.length} of {maxSelect} remaining properties selected
                </p>
                {ids.length > 1 && (
                  <button
                    type="button"
                    className="font-medium text-primary underline"
                    aria-expanded={compare}
                    onClick={() => setCompare(!compare)}
                  >
                    {compare ? "Hide comparison" : "Compare selected properties"}
                  </button>
                )}
                {compare && ids.length > 1 && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    {record.properties
                      .filter((item) => item.id && ids.includes(item.id))
                      .map((item) => (
                        <dl className="space-y-1 rounded-lg border p-3 text-sm" key={item.id}>
                          <dt className="font-medium">{item.title}</dt>
                          <dd>{item.locality}</dd>
                          <dd>
                            {item.property_type}
                            {item.bhk ? " · " + item.bhk : ""}
                          </dd>
                          <dd>{item.price ? inr.format(item.price) : "Price to be confirmed"}</dd>
                        </dl>
                      ))}
                  </div>
                )}
                <ConciergeVisitForm
                  requirement={record.requirement_id}
                  collection={collectionId}
                  token={token}
                  secret={secret}
                  ids={ids}
                  onSaved={() => {
                    select([]);
                    reload((current) => current + 1);
                  }}
                />
              </>
            )}
          </>
        )}
      </main>
    </PublicLayout>
  );
}
