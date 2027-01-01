import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const schema = z.array(
  z.object({
    id: z.string(),
    appointment_id: z.string(),
    due_at: z.string(),
    note: z.string(),
    completed_at: z.string().nullable(),
    kind: z.string(),
    title: z.string(),
  }),
);

export function AppointmentFollowups({ appointment }: { appointment?: string } = {}) {
  const [rows, setRows] = useState<z.infer<typeof schema> | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, reload] = useState(0);

  useEffect(() => {
    let current = true;
    void supabase
      .rpc("admin_appointment_followups", appointment ? { appointment } : {})
      .then(({ data, error }) => {
        const result = schema.safeParse(data);
        if (!current) return;
        if (!error && result.success) setRows(result.data);
        else setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [appointment, revision]);

  async function save(action: () => PromiseLike<{ error: unknown }>, message: string) {
    if (busy) return false;
    setBusy(true);
    try {
      const { error } = await action();
      if (error) {
        toast.error("Could not save the follow-up. Check the time and note.");
        return false;
      }
      toast.success(message);
      reload((value) => value + 1);
      return true;
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-5 space-y-3 rounded-lg border bg-card p-4">
      <h2 className="font-semibold text-primary">
        {appointment ? "Private appointment follow-ups" : "Follow-ups due today"}
      </h2>
      {failed && <p role="alert">Could not load follow-ups.</p>}
      {!failed && !rows && <p role="status">Loading follow-ups…</p>}
      {rows && !rows.length && <p>No follow-ups {appointment ? "recorded" : "due"}.</p>}
      {rows?.map((row) => (
        <article key={row.id} className="space-y-1 border-t pt-2">
          {!appointment &&
            (row.kind === "visit" ? (
              <Link
                to="/admin/visits/$visitId"
                params={{ visitId: row.appointment_id }}
                className="underline"
              >
                {row.title}
              </Link>
            ) : row.kind === "assistance" ? (
              <Link
                to="/admin/service-appointments/$appointmentId"
                params={{ appointmentId: row.appointment_id }}
                className="underline"
              >
                {row.title}
              </Link>
            ) : (
              <Link
                to="/admin/photoshoots/$shootId"
                params={{ shootId: row.appointment_id }}
                className="underline"
              >
                {row.title}
              </Link>
            ))}
          <p className="whitespace-pre-wrap break-words">{row.note}</p>
          <p className="text-sm text-muted-foreground">
            {row.completed_at ? "Completed" : "Due"}{" "}
            {new Date(row.completed_at ?? row.due_at).toLocaleString("en-IN", {
              timeZone: "Asia/Kolkata",
            })}{" "}
            IST
          </p>
          {!row.completed_at && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void save(
                  () => supabase.rpc("complete_appointment_followup", { followup: row.id }),
                  "Follow-up completed",
                )
              }
            >
              Mark follow-up complete
            </Button>
          )}
        </article>
      ))}
      {appointment && !failed && (
        <form
          className="space-y-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const fields = new FormData(form);
            const saved = await save(
              () =>
                supabase.rpc("add_appointment_followup", {
                  appointment,
                  due: String(fields.get("due") ?? ""),
                  note: String(fields.get("note") ?? ""),
                }),
              "Follow-up added",
            );
            if (saved) form.reset();
          }}
        >
          <label className="block">
            Due (IST)
            <Input name="due" type="datetime-local" required />
          </label>
          <label className="block">
            Private follow-up note
            <Textarea name="note" required minLength={5} maxLength={2000} />
          </label>
          <Button disabled={busy}>Add follow-up</Button>
        </form>
      )}
    </section>
  );
}
