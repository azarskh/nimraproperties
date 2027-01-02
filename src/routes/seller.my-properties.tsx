import { ownerPortfolioActivity, type OwnerPortfolioActivity } from "@/lib/owner-portfolio";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Building2 } from "lucide-react";
import { SellerAccountShell } from "@/components/seller/SellerAccountShell";
import { StatusBadge } from "@/components/ui/status-badge";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export const Route = createFileRoute("/seller/my-properties")({ component: MyProperties });
type Listing = Pick<
  Tables<"properties">,
  | "id"
  | "application_id"
  | "title"
  | "ref_code"
  | "status"
  | "photos"
  | "locality"
  | "city"
  | "property_type"
  | "bhk"
  | "price"
  | "carpet_area"
  | "builtup_area"
  | "interest_count"
> & { revision?: { status: string; remarks: string } };
type Card = {
  id: string;
  title: string;
  ref: string | null;
  status: string;
  photo: string | null;
  locality: string | null;
  city: string | null;
  propertyType: string;
  bhk: string | null;
  price: number | null;
  carpet: number | null;
  builtup: number | null;
  interests: number;
  revision?: string | undefined;
};

function MyProperties() {
  const [activity, setActivity] = useState<OwnerPortfolioActivity>();
  const [cards, setCards] = useState<Card[]>([]);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState("all");
  useEffect(() => {
    let active = true;
    void (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || !active) return;
      const [applications, listings, stats] = await Promise.all([
        supabase
          .from("seller_applications")
          .select("*")
          .eq("owner_user_id", user.id)
          .order("created_at", { ascending: false }),
        supabase.rpc("my_listings"),
        supabase.rpc("owner_portfolio_activity"),
      ]);
      if (!active) return;
      setLoading(false);
      if (applications.error || listings.error) return void setFailed(true);
      const owned = (listings.data ?? []) as unknown as Listing[];
      const linked = new Set(owned.map((item) => item.application_id).filter(Boolean));
      const rows: Card[] = [
        ...owned.map((item) => ({
          id: item.id,
          title: item.title,
          ref: item.ref_code,
          status: item.status,
          photo: item.photos?.[0] ?? null,
          locality: item.locality,
          city: item.city,
          propertyType: item.property_type,
          bhk: item.bhk,
          price: item.price,
          carpet: item.carpet_area,
          builtup: item.builtup_area,
          interests: item.interest_count,
          revision: item.revision?.status,
        })),
        ...(applications.data ?? [])
          .filter((item) => !linked.has(item.id))
          .map((item) => ({
            id: item.id,
            title: item.title,
            ref: item.ref_code,
            status: item.status === "converted" ? "approved" : item.status,
            photo: item.photo_paths?.[0] ?? null,
            locality: item.locality,
            city: item.city,
            propertyType: item.property_type,
            bhk:
              (item.details && typeof item.details === "object" && !Array.isArray(item.details)
                ? String(item.details["bhk"] ?? "")
                : "") || null,
            price: item.expected_price,
            carpet: null,
            builtup: null,
            interests: 0,
          })),
      ];
      setActivity(ownerPortfolioActivity.safeParse(stats.data).data);
      setCards(rows);
      const paths = [...new Set(rows.flatMap((row) => (row.photo ? [row.photo] : [])))];
      if (paths.length) {
        const signed = await supabase.storage.from("property-photos").createSignedUrls(paths, 1800);
        if (active)
          setPhotos(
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
  }, []);
  const visible = cards.filter(
    (card) =>
      filter === "all" ||
      (filter === "drafts"
        ? card.status === "draft"
        : filter === "published"
          ? card.status === "published"
          : filter === "review"
            ? ["pending_review", "under_verification", "changes_requested"].includes(card.status) ||
              card.revision === "pending_review"
            : ["archived", "sold", "rented", "rejected"].includes(card.status)),
  );
  return (
    <SellerAccountShell>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold text-primary">My Properties</h1>
          <p className="mt-2 text-muted-foreground">
            View your drafts, submissions and published listings.
          </p>
        </div>
        <Link
          to="/seller/dashboard"
          search={{ add: true }}
          className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
        >
          Add Property
        </Link>
      </div>
      <div className="mt-6 flex flex-wrap gap-2" aria-label="Property filters">
        {["all", "drafts", "published", "review", "history"].map((value) => (
          <button
            key={value}
            className={`rounded-md border px-3 py-2 text-sm capitalize ${filter === value ? "bg-primary text-primary-foreground" : "bg-card"}`}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {value}
          </button>
        ))}
      </div>
      {loading ? (
        <p className="mt-8">Loading your properties…</p>
      ) : failed ? (
        <p className="mt-8" role="alert">
          Your properties could not be loaded. Please refresh.
        </p>
      ) : !visible.length ? (
        <div className="mt-6 rounded-xl border border-dashed bg-card p-10 text-center">
          <Building2 className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 text-muted-foreground">No properties match this view.</p>
        </div>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((card) => (
            <article key={card.id} className="overflow-hidden rounded-xl border bg-card">
              <div className="aspect-[4/3] bg-secondary">
                {card.photo && photos[card.photo] ? (
                  <img
                    src={photos[card.photo]}
                    alt={`${card.title} cover`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="grid h-full place-items-center text-muted-foreground">
                    <Building2 className="h-10 w-10" aria-hidden="true" />
                  </div>
                )}
              </div>
              <div className="space-y-2 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="text-xs text-muted-foreground">{card.ref ?? "Submission"}</span>
                  <StatusBadge status={card.status} />
                </div>
                <h2 className="font-semibold text-primary">{card.title}</h2>
                <p className="text-sm text-muted-foreground">
                  {card.locality}, {card.city}
                </p>
                <p className="text-sm">
                  {[card.bhk, card.propertyType].filter(Boolean).join(" · ")}
                  {card.carpet ? ` · Carpet ${card.carpet} sq ft` : ""}
                  {card.builtup ? ` · Built-up ${card.builtup} sq ft` : ""}
                </p>
                {card.price != null && (
                  <p className="font-semibold">₹{Number(card.price).toLocaleString("en-IN")}</p>
                )}
                {card.revision && card.revision !== "approved" && (
                  <p className="text-sm">
                    Update: <StatusBadge status={card.revision} />
                  </p>
                )}
                {activity?.[card.id] && (
                  <p className="text-sm text-muted-foreground">
                    {activity[card.id]?.views} views · {card.interests} interested ·{" "}
                    {activity[card.id]?.completed_visits} completed visits
                  </p>
                )}
                <Link
                  to="/seller/property/$propertyId"
                  params={{ propertyId: card.id }}
                  className="inline-block text-sm font-semibold text-primary underline"
                >
                  View details
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </SellerAccountShell>
  );
}
