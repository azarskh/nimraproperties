import { recordSharedFormOpen } from "@/lib/shared-form-tracking";
import { useEffect, useState } from "react";
import { z } from "zod";
import { listPublicProperties, type PublicProperty } from "@/lib/public.functions";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  RepresentativePhotoLabel,
  isRepresentativePhoto,
} from "@/components/public/RepresentativePhotoLabel";

const options = [
  ["interested", "Interested, let’s proceed"],
  ["need_details", "I need more details"],
  ["need_time", "I need time to decide"],
  ["not_interested", "Not interested"],
] as const;
const stopSchema = z.object({
  id: z.string(),
  property_id: z.string().uuid(),
  title: z.string(),
  response: z.string().nullable(),
  comment: z.string().nullable(),
});

export function VisitFeedback({
  appointment,
  token,
  secret,
}: {
  appointment: string;
  token?: string | null;
  secret?: string | null;
}) {
  const [items, setItems] = useState<z.infer<typeof stopSchema>[]>();
  const [failed, setFailed] = useState(false);
  const [photos, setPhotos] = useState<PublicProperty[]>([]);
  useEffect(() => {
    let active = true;
    void supabase
      .rpc("concierge_feedback_stops", {
        appointment,
        token: token ?? null,
        access_secret: secret ?? null,
      })
      .then(async ({ data, error }) => {
        if (!active) return;
        const parsed = stopSchema.array().safeParse(data);
        setFailed(!!error || !parsed.success);
        setItems(parsed.success ? parsed.data : []);
        if (parsed.success && parsed.data.length) {
          recordSharedFormOpen("visit_feedback", appointment, token);
          try {
            const { items } = await listPublicProperties({
              data: { ids: parsed.data.map((item) => item.property_id), pageSize: 30 },
            });
            if (active) setPhotos(items);
          } catch {
            // Feedback remains available if the listing photo is unavailable.
          }
        }
      });
    return () => {
      active = false;
    };
  }, [appointment, token, secret]);

  if (failed) return <p role="alert">Feedback could not load. Refresh to try again.</p>;
  if (!items) return <p role="status">Loading visited properties…</p>;
  if (!items.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-primary">How did your visit go?</h2>
      {items.map((stop) => (
        <StopFeedback
          key={stop.id}
          photo={photos.find((item) => item.id === stop.property_id)?.photo_urls[0] ?? ""}
          photoPath={photos.find((item) => item.id === stop.property_id)?.photos[0]}
          stop={stop}
          token={token ?? null}
          secret={secret ?? null}
        />
      ))}
    </section>
  );
}

function StopFeedback({
  photo,
  photoPath,
  stop,
  token,
  secret,
}: {
  photo: string;
  photoPath: string | undefined;
  stop: z.infer<typeof stopSchema>;
  token?: string | null;
  secret?: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  return (
    <form
      className="space-y-3 rounded-lg border bg-card p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const values = new FormData(event.currentTarget);
        setBusy(true);
        try {
          const { error } = await supabase.rpc("save_concierge_feedback", {
            stop: stop.id,
            response: String(values.get("response")),
            comment: String(values.get("comment") ?? ""),
            token: token ?? null,
            access_secret: secret ?? null,
          });
          setFeedback(
            error
              ? { error: true, text: "Could not save your feedback. Try again." }
              : { error: false, text: "Feedback saved." },
          );
        } catch {
          setFeedback({ error: true, text: "Could not save your feedback. Try again." });
        } finally {
          setBusy(false);
        }
      }}
    >
      {photo && (
        <div className="relative w-full max-w-64">
          <img
            src={photo}
            alt={
              isRepresentativePhoto(photoPath) ? "Representative image, not actual property" : ""
            }
            loading="lazy"
            className="aspect-[2/1] w-full rounded-md object-cover"
          />
          <RepresentativePhotoLabel path={photoPath} small />
        </div>
      )}
      <h3 className="font-medium">{stop.title}</h3>
      <label className="block space-y-1 text-sm">
        <span>What would you like to do?</span>
        <select
          name="response"
          required
          defaultValue={stop.response ?? ""}
          className="w-full rounded-md border bg-background px-3"
        >
          <option value="" disabled>
            Choose an outcome
          </option>
          {options.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1 text-sm">
        <span>Comment (optional)</span>
        <Textarea maxLength={1000} rows={2} name="comment" defaultValue={stop.comment ?? ""} />
      </label>
      {feedback && (
        <p className="text-sm" role={feedback.error ? "alert" : "status"}>
          {feedback.text}
        </p>
      )}
      <Button variant="outline" disabled={busy}>
        {busy ? "Saving…" : "Save feedback"}
      </Button>
    </form>
  );
}
