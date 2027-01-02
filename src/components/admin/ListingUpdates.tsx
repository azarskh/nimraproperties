import { TermsSummary } from "@/components/property/ListingTerms";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { parsePhotoMetadata } from "@/lib/property-listing";
type Fields = Record<string, unknown> & { photos: string[]; photo_metadata: unknown };
type Update = {
  id: string;
  version: string;
  title: string;
  ref: string;
  current: Fields;
  proposal: Fields;
  stale: boolean;
  listing_status?: string;
};
function show(value: unknown): string {
  if (value == null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.map(show).join(", ") || "—";
  if (typeof value === "object")
    return (
      Object.entries(value)
        .filter(([, v]) => v != null && v !== "" && (!Array.isArray(v) || v.length))
        .map(([key, v]) => key.replaceAll("_", " ") + ": " + show(v))
        .join(" · ") || "—"
    );
  return String(value);
}
function Review({ row, done }: { row: Update; done: () => void }) {
  const [note, setNote] = useState(""),
    [saving, setSaving] = useState(false),
    [urls, setUrls] = useState<Record<string, string>>({});
  const [failed, fail] = useState(false);
  useEffect(() => {
    let active = true;
    const paths = [...new Set([...row.current.photos, ...row.proposal.photos])];
    if (paths.length)
      void supabase.storage
        .from("property-photos")
        .createSignedUrls(paths, 1800)
        .then(({ data, error }) => {
          if (!active) return;
          if (error || data?.some((p) => !p.signedUrl)) fail(true);
          setUrls(
            Object.fromEntries(
              (data ?? []).flatMap((p) => (p.path && p.signedUrl ? [[p.path, p.signedUrl]] : [])),
            ),
          );
        });
    return () => {
      active = false;
    };
  }, [row]);
  async function decide(decision: string) {
    if (saving) return;
    if (decision !== "approved" && !note.trim())
      return void toast.error("Explain the decision to the Owner.");
    setSaving(true);
    const { error } = await supabase.rpc("review_revision", {
      pid: row.id,
      expected: row.version,
      decision,
      note,
    });
    setSaving(false);
    if (error)
      return void toast.error("Could not review this update. Refresh to check the latest version.");
    toast.success(
      decision === "approved"
        ? row.listing_status === "draft"
          ? "Draft approved. You can now publish the property."
          : "Live listing updated."
        : "Decision sent to the Owner.",
    );
    done();
  }
  return (
    <section className="space-y-5">
      <header>
        <p className="text-sm text-muted-foreground">{row.ref}</p>
        <h1 className="text-2xl font-semibold text-primary">{row.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {row.listing_status === "draft"
            ? "Review the Owner’s updated draft before publishing it."
            : "Compare the proposed changes before updating the published listing."}
        </p>
      </header>
      {row.stale && (
        <p role="alert">
          The live listing has changed. Request a fresh edit or reject this update.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 text-sm">
        <strong>{row.listing_status === "draft" ? "Current draft" : "Live listing"}</strong>
        <strong>Owner proposal</strong>
        {Object.keys(row.current)
          .filter(
            (k) =>
              !["photos", "photo_metadata"].includes(k) &&
              JSON.stringify(row.current[k]) !== JSON.stringify(row.proposal[k]),
          )
          .map((k) => (
            <div key={k} className="col-span-full grid grid-cols-2 gap-3 border-t pt-2">
              <h3 className="col-span-full font-semibold capitalize">{k.replaceAll("_", " ")}</h3>
              {[row.current, row.proposal].map((v, i) =>
                k === "listing_terms" ? (
                  <TermsSummary data={v} publicOnly key={i} />
                ) : (
                  <p className="break-words" key={i}>
                    {show(v[k])}
                  </p>
                ),
              )}
            </div>
          ))}
      </div>
      <details
        className="rounded-xl border bg-card p-4"
        open={
          JSON.stringify([row.current.photos, row.current.photo_metadata]) !==
            JSON.stringify([row.proposal.photos, row.proposal.photo_metadata]) || undefined
        }
      >
        <summary className="cursor-pointer font-medium">Photo comparison</summary>
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
          {[row.current, row.proposal].map((v, i) => (
            <div key={i} className="space-y-2">
              <strong>
                {i ? "Proposed" : "Current"} photos ({v.photos.length})
              </strong>
              {parsePhotoMetadata(v.photo_metadata, v.photos).map((p, j) => (
                <a
                  key={p.path}
                  href={urls[p.path]}
                  target="_blank"
                  rel="noreferrer"
                  className="block"
                >
                  <img
                    className="aspect-video w-full rounded-md bg-secondary object-contain"
                    src={urls[p.path]}
                    alt={p.category}
                    onError={() => fail(true)}
                  />
                  {j === 0 ? "Cover · " : ""}
                  {p.category}
                </a>
              ))}
            </div>
          ))}
        </div>
      </details>
      {failed && <p role="alert">Some photos could not be loaded. Please refresh.</p>}
      <label className="text-sm font-medium">
        Remarks for the Owner
        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={1500}
          placeholder="Required for rejection or corrections"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={saving || row.stale || failed || row.proposal.photos.some((p) => !urls[p])}
          onClick={() => void decide("approved")}
        >
          Approve and publish
        </Button>
        <Button
          disabled={saving}
          variant="outline"
          onClick={() => void decide("changes_requested")}
        >
          Request corrections
        </Button>
        <Button disabled={saving} variant="destructive" onClick={() => void decide("rejected")}>
          Reject
        </Button>
      </div>
    </section>
  );
}

function usePendingRevisions() {
  const [rows, set] = useState<Update[] | null>(null);
  const [failed, fail] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.rpc("pending_revisions").then(({ data, error }) => {
      if (active) {
        if (error) fail(true);
        else set(data as unknown as Update[]);
      }
    });
    return () => {
      active = false;
    };
  }, []);
  return { rows, failed };
}

export function ListingRevisionRecord({
  propertyId,
  onReviewed,
}: {
  propertyId: string;
  onReviewed: () => void;
}) {
  const { rows, failed } = usePendingRevisions();
  if (failed) return <p role="alert">Could not load this property update.</p>;
  if (!rows) return <p role="status">Loading proposed changes...</p>;
  const row = rows.find((item) => item.id === propertyId);
  return row ? (
    <Review row={row} done={onReviewed} />
  ) : (
    <p>This property has no pending revision to review.</p>
  );
}

export function ListingUpdates({ compact = false }: { compact?: boolean }) {
  const { rows, failed } = usePendingRevisions();
  if (failed) return <p role="alert">Could not load pending property updates.</p>;
  if (!rows?.length) return null;
  if (compact)
    return (
      <Link
        className="mt-5 block rounded-xl border bg-secondary p-4 font-semibold text-primary"
        to="/admin/applications"
      >
        {rows.length} pending property {rows.length === 1 ? "update" : "updates"} · Review changes →
      </Link>
    );
  return (
    <section className="mt-5 rounded-xl border bg-card p-4">
      <h2 className="mb-2 font-semibold">Pending property updates ({rows.length})</h2>
      {rows.map((row) => (
        <Link
          key={row.id}
          to="/admin/applications/revisions/$propertyId"
          params={{ propertyId: row.id }}
          className="flex flex-wrap justify-between gap-2 border-t py-3 text-left text-sm hover:bg-muted/30"
        >
          <span>
            {row.ref} · {row.title}
          </span>
          <span className="font-semibold text-primary">Review changes</span>
        </Link>
      ))}
    </section>
  );
}
