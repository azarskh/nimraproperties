import { TermsSummary } from "@/components/property/ListingTerms";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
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
      return void toast.error("Explain the decision to the seller.");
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
      decision === "approved" ? "Live listing updated." : "Decision sent to the seller.",
    );
    done();
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {row.ref} · {row.title}
        </DialogTitle>
        <DialogDescription>
          Compare changed fields and check the photo order before publishing.
        </DialogDescription>
      </DialogHeader>
      {row.stale && (
        <p role="alert">
          The live listing has changed. Request a fresh edit or reject this update.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 text-sm">
        <strong>Live listing</strong>
        <strong>Seller proposal</strong>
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
      {failed && <p role="alert">Some photos could not be loaded. Please refresh.</p>}
      <label className="text-sm font-medium">
        Remarks for seller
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
    </>
  );
}
export function ListingUpdates({ compact = false }: { compact?: boolean }) {
  const [rows, set] = useState<Update[]>([]),
    [selected, select] = useState<Update | null>(null),
    [failed, fail] = useState(false);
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
  if (failed) return <p role="alert">Could not load pending property updates.</p>;
  if (!rows.length) return null;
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
        <button
          key={row.id}
          className="flex w-full flex-wrap justify-between gap-2 border-t py-3 text-left text-sm"
          onClick={() => select(row)}
        >
          {row.ref} · {row.title}
          <span className="font-semibold text-primary">Review changes →</span>
        </button>
      ))}
      <Dialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) select(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
          {selected && (
            <Review
              row={selected}
              done={() => {
                set((items) => items.filter((r) => r.id !== selected.id));
                select(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
