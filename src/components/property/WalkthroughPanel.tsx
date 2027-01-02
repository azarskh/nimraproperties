import { useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { verifyWalkthroughUpload } from "@/lib/walkthrough.functions";
import { walkthroughMaxBytes } from "@/lib/walkthrough-validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/ui/status-badge";

const schema = z.array(
  z.object({
    id: z.string(),
    status: z.string(),
    path: z.string().nullable(),
    duration_ms: z.number(),
    note: z.string().nullable(),
  }),
);
type Row = z.infer<typeof schema>[number] & { url?: string };

export function WalkthroughPanel({
  property,
  admin = false,
  readOnly = false,
  onBusyChange,
}: {
  property: string;
  admin?: boolean;
  readOnly?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<"uploading" | "checking" | null>(null);
  const [error, setError] = useState(false);
  const [revision, reload] = useState(0);
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  useEffect(() => {
    let current = true;
    void supabase.rpc("property_walkthrough_review", { property }).then(async ({ data, error }) => {
      if (!current) return;
      const parsed = schema.safeParse(data);
      setError(Boolean(error) || !parsed.success);
      if (!parsed.success) return;
      const latest = Array.from(new Set(parsed.data.map((row) => row.status))).flatMap(
        (status) => parsed.data.find((row) => row.status === status) ?? [],
      );
      const signed = await Promise.all(
        latest.map(async (row): Promise<Row> => {
          if (!row.path) return row;
          const result = await supabase.storage
            .from("property-walkthroughs")
            .createSignedUrl(row.path, 1800);
          return result.data ? { ...row, url: result.data.signedUrl } : row;
        }),
      );
      if (current) setRows(signed);
    });
    return () => {
      current = false;
    };
  }, [property, revision]);

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const file = new FormData(form).get("video");
    if (
      !(file instanceof File) ||
      !file.name.toLowerCase().endsWith(".mp4") ||
      !file.size ||
      file.size > walkthroughMaxBytes
    ) {
      toast.error("Choose an MP4 file up to 50 MB.");
      return;
    }
    setBusy(true);
    let uploaded = "";
    try {
      const {
        data: { session },
        error: authError,
      } = await supabase.auth.getSession();
      if (!session || authError) throw Error("Sign in again before uploading.");
      const user = session.user;
      setStage("uploading");
      const path = `${user.id}/${crypto.randomUUID()}.mp4`;
      const result = await supabase.storage
        .from("property-walkthroughs")
        .upload(path, file, { contentType: "video/mp4" });
      if (result.error)
        throw Error(
          "Could not upload the video. Confirm it is an MP4 under 50 MB and retry on a stable connection.",
        );
      uploaded = path;
      setStage("checking");
      await verifyWalkthroughUpload({
        data: { property, path },
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      form.reset();
      toast.success(
        admin ? "Video saved. Check and approve its content below." : "Walkthrough sent for review",
      );
      reload((value) => value + 1);
    } catch (cause) {
      if (uploaded) await supabase.storage.from("property-walkthroughs").remove([uploaded]);
      toast.error(cause instanceof Error ? cause.message : "Could not submit the walkthrough.");
    } finally {
      setStage(null);
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <h2 className="font-semibold text-primary">Property walkthrough video</h2>
      <p className="text-sm text-muted-foreground">
        {readOnly
          ? "Approved and pending walkthroughs saved for this listing."
          : "One MP4 up to 50 MB and two minutes. The current approved video stays visible while a replacement is reviewed."}
      </p>
      {error && <p role="alert">Could not load the walkthrough review.</p>}
      {!error && !readOnly && (
        <form className="space-y-2" onSubmit={(event) => void upload(event)}>
          <label className="block">
            Walkthrough MP4
            <Input type="file" name="video" accept="video/mp4,.mp4" required />
          </label>
          <Button disabled={busy}>
            {stage === "uploading"
              ? "Uploading video…"
              : stage === "checking"
                ? "Checking video…"
                : admin
                  ? "Save video"
                  : "Upload for review"}
          </Button>
        </form>
      )}
      {!error && rows.length === 0 && (
        <p className="text-sm text-muted-foreground">No walkthrough video saved.</p>
      )}
      {rows.map((row) => (
        <article key={row.id} className="space-y-2 rounded border p-3">
          <p>
            <StatusBadge status={row.status} /> · {Math.ceil(row.duration_ms / 1000)} seconds
          </p>
          {row.url && (
            <video
              aria-label="Property walkthrough preview"
              src={row.url}
              controls
              playsInline
              preload="none"
              className="max-h-80 w-full rounded bg-black"
            />
          )}
          {row.note && <p className="whitespace-pre-wrap break-words">{row.note}</p>}
          {admin && !readOnly && row.status === "pending" && (
            <form
              className="space-y-2"
              onSubmit={async (event) => {
                event.preventDefault();
                if (busy) return;
                const form = new FormData(event.currentTarget);
                setBusy(true);
                try {
                  const result = await supabase.rpc("review_property_walkthrough", {
                    walkthrough: row.id,
                    approved: form.get("decision") === "approve",
                    reason: String(form.get("reason") ?? ""),
                  });
                  if (result.error)
                    toast.error("Could not save the review. A rejection needs a reason.");
                  else {
                    toast.success("Walkthrough review saved");
                    reload((value) => value + 1);
                  }
                } finally {
                  setBusy(false);
                }
              }}
            >
              <p>
                Before approval, check for contact details, flat numbers, documents and other
                private content.
              </p>
              <label className="block">
                Video visibility
                <select
                  name="decision"
                  className="block h-10 w-full rounded border bg-background px-3 pr-9"
                  required
                  defaultValue=""
                >
                  <option value="" disabled>
                    Choose a decision
                  </option>
                  <option value="approve">Approve for public display</option>
                  <option value="reject">Reject video</option>
                </select>
              </label>
              <label className="block">
                Review notes
                <Textarea name="reason" maxLength={1000} />
              </label>
              <Button disabled={busy}>Confirm video decision</Button>
            </form>
          )}
        </article>
      ))}
    </section>
  );
}
