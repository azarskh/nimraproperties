import { useCallback, useEffect, useState } from "react";
import {
  getOwnerReviewPhotos,
  categorizeOwnerReviewPhoto,
  uploadOwnerReviewPhoto,
  removeOwnerReviewPhoto,
  getOwnerReviewVideos,
  getAuthenticatedOwnerReviewVideos,
} from "@/lib/owner-review.functions";
import { PROPERTY_PHOTO_CATEGORIES } from "@/lib/constants";
import type { PhotoCategory } from "@/lib/property-listing";
import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Photo = { path: string; category: PhotoCategory; url: string };
type Video = { status: "pending" | "approved"; duration_ms: number; url: string };
type Pending = { id: string; file: File; category: PhotoCategory };

export function OwnerReviewMedia({
  review,
  token,
  editable,
  onBusy,
  revision,
  onRevision,
}: {
  review: string;
  token: string | null;
  editable: boolean;
  onBusy: (busy: boolean) => void;
  revision: number;
  onRevision: (revision: number) => void;
}) {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [videoError, setVideoError] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const loadPhotos = useCallback(async () => {
    if (token) return getOwnerReviewPhotos({ data: { review, token } });
    const result = await supabase.rpc("authenticated_concierge_review_photo_paths", { review });
    const parsed = z
      .array(
        z.object({ path: z.string(), category: z.enum(PROPERTY_PHOTO_CATEGORIES).catch("Other") }),
      )
      .safeParse(result.data);
    if (result.error || !parsed.success) throw Error("Could not load photos");
    return Promise.all(
      parsed.data.map(async (photo) => {
        const signed = await supabase.storage
          .from("property-photos")
          .createSignedUrl(photo.path, 600);
        return { ...photo, url: signed.data?.signedUrl ?? "" };
      }),
    );
  }, [review, token]);
  const loadVideos = useCallback(async () => {
    if (token) return getOwnerReviewVideos({ data: { review, token } });
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) throw Error("Sign in to preview private media.");
    return getAuthenticatedOwnerReviewVideos({
      data: { review },
      headers: { Authorization: "Bearer " + session.access_token },
    });
  }, [review, token]);
  useEffect(() => {
    let active = true;
    const load = () =>
      void loadVideos().then(
        (rows) => {
          if (active) {
            setVideos(rows);
            setVideoError(false);
          }
        },
        () => {
          if (active) setVideoError(true);
        },
      );
    load();
    const timer = window.setInterval(load, 480000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [loadVideos]);
  async function refresh() {
    const rows = await loadPhotos();
    setPhotos(rows);
  }
  useEffect(() => {
    let active = true;
    const load = () =>
      void loadPhotos().then(
        (rows) => {
          if (active) {
            setPhotos(rows);
            setError("");
          }
        },
        () => {
          if (active)
            setError("Could not load private photos. Retry or ask Nimra for the latest link.");
        },
      );
    load();
    const timer = window.setInterval(load, 480000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [loadPhotos]);
  useEffect(() => {
    const local = Object.fromEntries(
      pending.map((item) => [item.id, URL.createObjectURL(item.file)]),
    );
    setPreviews(local);
    return () => Object.values(local).forEach((url) => URL.revokeObjectURL(url));
  }, [pending]);
  useEffect(() => {
    onBusy(
      editable &&
        (busy ||
          photos === null ||
          pending.length > 0 ||
          photos.some((photo) => !photo.url) ||
          videoError ||
          videos === null ||
          videos.some((video) => !video.url)),
    );
  }, [busy, editable, photos, pending.length, onBusy, videoError, videos]);
  function lock(value: boolean) {
    setBusy(value);
    if (value) onBusy(true);
  }
  async function upload() {
    if (busy || !photos || !pending.length || !token) return;
    lock(true);
    setError("");
    setNotice("");
    let added = 0;
    let expectedRevision = revision;
    try {
      for (const item of pending) {
        const data = new FormData();
        data.set("review", review);
        data.set("token", token);
        data.set("photo", item.file);
        data.set("category", item.category);
        data.set("expected_revision", String(expectedRevision));
        const result = await uploadOwnerReviewPhoto({ data });
        expectedRevision = result.revision;
        onRevision(expectedRevision);
        added++;
        setPending((items) => items.filter((p) => p.id !== item.id));
      }
      setNotice(added + " photo" + (added === 1 ? "" : "s") + " saved to your private draft.");
    } catch {
      setError(
        "Some photos could not be added. Saved photos are retained. If the draft was updated, refresh this same private link before retrying.",
      );
    } finally {
      try {
        await refresh();
      } catch {
        setError("Unable to refresh the gallery. Reload the latest review before approving.");
      }
      lock(false);
    }
  }
  async function removePhoto(photo: Photo) {
    if (!token || busy || !editable) return;
    if (
      !window.confirm(
        "Remove this photo from your private draft? You can add a replacement before sending your review.",
      )
    )
      return;
    lock(true);
    setError("");
    setNotice("");
    try {
      const result = await removeOwnerReviewPhoto({
        data: { review, token, object_path: photo.path, expected_revision: revision },
      });
      onRevision(result.revision);
      await refresh();
      setNotice("Photo removed from your draft. You can now add a replacement.");
    } catch {
      setError("Could not remove the photo. Refresh this same private link before approving.");
    } finally {
      lock(false);
    }
  }
  function categorySelect(
    category: PhotoCategory,
    change: (category: PhotoCategory) => void,
    disabled: boolean,
    label: string,
  ) {
    return (
      <label className="block space-y-1 text-xs font-medium">
        {label}
        <select
          className="h-10 w-full rounded border bg-background px-2"
          disabled={disabled}
          value={category}
          onChange={(event) => change(event.target.value as PhotoCategory)}
        >
          {PROPERTY_PHOTO_CATEGORIES.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <section className="space-y-4 rounded-lg border bg-card p-4" aria-label="Review listing media">
      <div>
        <h2 className="font-semibold text-primary">2. Review property media</h2>
        <p className="text-sm text-muted-foreground">
          These are the photos saved on your listing. They remain private until Nimra publishes it.
        </p>
      </div>
      {photos === null ? (
        <p role="status">Loading photos…</p>
      ) : photos.length === 0 ? (
        <p className="text-sm">No photos saved yet.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((photo, index) => (
            <li className="overflow-hidden rounded-lg border" key={photo.path}>
              {photo.url ? (
                <a href={photo.url} target="_blank" rel="noreferrer">
                  <img
                    className="aspect-[4/3] w-full object-cover"
                    alt={photo.category + " photo " + (index + 1)}
                    src={photo.url}
                  />
                </a>
              ) : (
                <div className="grid aspect-[4/3] place-content-center bg-muted text-xs">
                  Preview unavailable
                </div>
              )}
              <div className="space-y-1 p-2">
                {index === 0 && <p className="text-xs font-medium">Cover photo</p>}
                {editable && token ? (
                  categorySelect(
                    photo.category,
                    async (category) => {
                      lock(true);
                      setError("");
                      try {
                        const result = await categorizeOwnerReviewPhoto({
                          data: {
                            review,
                            token,
                            object_path: photo.path,
                            photo_category: category,
                            expected_revision: revision,
                          },
                        });
                        onRevision(result.revision);
                        await refresh();
                        setNotice("Photo category saved.");
                      } catch {
                        setError(
                          "Could not save the category. Refresh this same private link before retrying.",
                        );
                      } finally {
                        lock(false);
                      }
                    },
                    busy,
                    "Photo category",
                  )
                ) : (
                  <p className="text-xs">{photo.category}</p>
                )}
                {editable && token && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void removePhoto(photo)}
                    aria-label={"Remove photo " + (index + 1)}
                  >
                    Remove photo
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {editable && token && photos && (
        <div className="space-y-3">
          <p className="text-sm font-medium">{photos.length} of 8 photos saved</p>
          <label className="block space-y-1 text-sm">
            Add multiple photos (JPEG, PNG or WebP; 4 MB each)
            <Input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              disabled={busy || photos.length + pending.length >= 8}
              onChange={(event) => {
                const selected = Array.from(event.target.files ?? []);
                event.target.value = "";
                if (
                  selected.some(
                    (file) =>
                      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
                      file.size < 16 ||
                      file.size > 4 * 1024 * 1024,
                  ) ||
                  selected.length + photos.length + pending.length > 8
                ) {
                  setError(
                    "Choose up to 8 photos in total, each JPEG, PNG or WebP and no larger than 4 MB.",
                  );
                  return;
                }
                setError("");
                setPending((items) => [
                  ...items,
                  ...selected.map((file): Pending => ({
                    file,
                    id: crypto.randomUUID(),
                    category: "Other",
                  })),
                ]);
              }}
            />
          </label>
          {pending.length > 0 && (
            <>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {pending.map((item) => (
                  <li key={item.id} className="overflow-hidden rounded border">
                    <img
                      src={previews[item.id]}
                      alt={item.file.name}
                      className="aspect-[4/3] w-full object-cover"
                    />
                    <div className="space-y-2 p-2">
                      {categorySelect(
                        item.category,
                        (category) =>
                          setPending((items) =>
                            items.map((p) => (p.id === item.id ? { ...p, category } : p)),
                          ),
                        busy,
                        "Photo category",
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => setPending((items) => items.filter((p) => p.id !== item.id))}
                      >
                        Remove
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
              <Button type="button" onClick={() => void upload()} disabled={busy}>
                {busy
                  ? "Saving photos…"
                  : "Save " +
                    pending.length +
                    " selected photo" +
                    (pending.length === 1 ? "" : "s")}
              </Button>
            </>
          )}
          {pending.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Save or remove selected photos before submitting your review.
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            For a video walkthrough, sign into your Owner account and open this listing. You can
            submit an MP4 up to 50 MB for Nimra to review.
          </p>
        </div>
      )}
      <div className="space-y-3 border-t pt-4">
        <h3 className="font-semibold text-primary">Property walkthrough video</h3>
        <p className="text-sm text-muted-foreground">
          Review any videos Nimra has added to your draft. Pending videos require Nimra approval
          before publication.
        </p>
        {videoError ? (
          <div role="alert" className="space-y-2 text-sm text-destructive">
            Could not load private walkthroughs.
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                void loadVideos().then(
                  (rows) => {
                    setVideos(rows);
                    setVideoError(false);
                  },
                  () => setVideoError(true),
                )
              }
            >
              Retry videos
            </Button>
          </div>
        ) : videos === null ? (
          <p role="status" className="text-sm">
            Loading walkthroughs.
          </p>
        ) : videos.length === 0 ? (
          <p className="text-sm text-muted-foreground">No walkthrough video saved yet.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {videos.map((video) => (
              <div className="space-y-1 rounded-lg border p-2" key={video.status}>
                <p className="text-xs font-medium">
                  {video.status === "approved" ? "Approved walkthrough" : "Pending review"}
                </p>
                {video.url ? (
                  <video
                    key={video.url}
                    src={video.url}
                    controls
                    playsInline
                    preload="metadata"
                    className="aspect-video w-full rounded bg-black"
                    aria-label={video.status + " property walkthrough"}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">Preview unavailable</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {notice && (
        <p role="status" className="text-sm text-primary">
          {notice}
        </p>
      )}
      {error && (
        <div role="alert" className="space-y-2 text-sm text-destructive">
          <p>{error}</p>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void refresh().then(
                () => setError(""),
                () => setError("Could not load photos. Open the latest review link."),
              )
            }
          >
            Retry gallery
          </Button>
        </div>
      )}
    </section>
  );
}
