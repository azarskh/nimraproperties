import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const schema = z.object({
  version: z.string(),
  status: z.string(),
  grouped: z.boolean().optional(),
  ready: z.boolean(),
  confirmed: z.boolean(),
  can_respond: z.boolean(),
  starts_at: z.string().nullable(),
  meeting_point: z.string().nullable(),
  itinerary: z.array(z.object({ title: z.string(), time: z.string().nullable() })),
});
const dateTime = (value: string) =>
  new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) + " IST";

export function ConciergeVisitSchedule({
  appointment,
  token,
  secret,
  onChanged,
}: {
  appointment: string;
  token?: string | null;
  secret?: string | null;
  onChanged: () => void;
}) {
  const [record, setRecord] = useState<z.infer<typeof schema>>();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [version, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    void supabase
      .rpc("concierge_appointment_view", {
        appointment,
        token: token ?? null,
        access_secret: secret ?? null,
      })
      .then(
        ({ data }) => {
          if (!active) return;
          const parsed = schema.safeParse(data);
          setRecord(parsed.success ? parsed.data : undefined);
        },
        () => {
          if (active) setIssue("Could not load the appointment. Refresh to try again.");
        },
      );
    return () => {
      active = false;
    };
  }, [appointment, token, secret, version]);

  async function respond(
    operation: string,
    explanation: string | null = null,
    keep_original: boolean | null = null,
  ) {
    if (!record || busy) return;
    setBusy(true);
    setIssue("");
    try {
      const { error } =
        record.grouped && operation === "cancel"
          ? await supabase.rpc("customer_cancel_guided_visit", {
              appointment,
              token: token ?? null,
              access_secret: secret ?? null,
              reason: explanation,
            })
          : await supabase.rpc("respond_concierge_appointment", {
              appointment,
              version: record.version,
              operation,
              token: token ?? null,
              access_secret: secret ?? null,
              explanation,
              keep_original,
            });
      if (error)
        setIssue("Could not save the response. Refresh and check the current appointment.");
      else {
        refresh((current) => current + 1);
        onChanged();
      }
    } catch {
      setIssue("The connection was interrupted. Refresh to check whether your response was saved.");
    } finally {
      setBusy(false);
    }
  }
  if (!record) return issue ? <p role="alert">{issue}</p> : null;
  if (record.grouped)
    return (
      <div className="space-y-3 text-sm">
        {record.itinerary.map((item, index) => (
          <p key={index}>
            <strong>{item.title}</strong>
            {item.time ? " · " + dateTime(item.time) : ""}
          </p>
        ))}
        {record.status === "requested" && <p>A Nimra representative will get in touch soon.</p>}
        {record.status === "scheduled" && (
          <p>Confirmed. Nimra will coordinate your guided visit.</p>
        )}
        {["requested", "scheduled"].includes(record.status) && (
          <p>Need a different time? Contact Nimra to reschedule.</p>
        )}
        {["requested", "scheduled"].includes(record.status) &&
          record.starts_at &&
          Date.parse(record.starts_at) > Date.now() && (
            <details>
              <summary className="cursor-pointer text-primary underline">Cancel this visit</summary>
              <form
                className="mt-2 space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void respond(
                    "cancel",
                    String(new FormData(event.currentTarget).get("reason") ?? ""),
                  );
                }}
              >
                <label className="block">
                  Cancellation reason
                  <Textarea name="reason" minLength={3} maxLength={1000} required />
                </label>
                <Button disabled={busy} variant="outline">
                  Cancel visit
                </Button>
              </form>
            </details>
          )}
        {issue && (
          <p role="alert" className="text-destructive">
            {issue}
          </p>
        )}
      </div>
    );
  const proposed = ["proposed", "awaiting_confirmation"].includes(record.status) && record.ready;
  const scheduled = record.status === "scheduled";
  const closed = ["completed", "cancelled", "no_show"].includes(record.status);
  return (
    <div className="space-y-3">
      {issue && (
        <p role="alert" className="text-sm text-destructive">
          {issue}
        </p>
      )}
      {record.starts_at && (proposed || scheduled) && (
        <p>
          <strong>{scheduled ? "Confirmed time" : "Proposed time"}</strong>{" "}
          {dateTime(record.starts_at)}
        </p>
      )}
      {record.meeting_point && scheduled && (
        <p>
          <strong>Nimra meeting point</strong> {record.meeting_point}
        </p>
      )}
      {record.itinerary.length > 0 && (proposed || scheduled) && (
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          {record.itinerary.map((item, index) => (
            <li key={index}>
              {item.title}
              {item.time ? " · " + dateTime(item.time) : ""}
            </li>
          ))}
        </ol>
      )}
      {record.can_respond && proposed && !record.confirmed && (
        <Button disabled={busy} onClick={() => void respond("confirm")}>
          Confirm this time
        </Button>
      )}
      {proposed && record.confirmed && (
        <p className="text-sm">You agreed to this time. Nimra will finalize the visit.</p>
      )}
      {!record.can_respond && (proposed || scheduled) && (
        <p className="text-sm">
          Nimra will verify your contact details before you can confirm or change the schedule here.
        </p>
      )}
      {record.can_respond && !closed && (
        <details className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium text-primary">
            Change or cancel this visit
          </summary>
          <form
            className="mt-2 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const values = new FormData(event.currentTarget);
              const original = values.get("original");
              void respond(
                String(values.get("operation")),
                String(values.get("explanation") ?? ""),
                original === null ? null : original === "yes",
              );
            }}
          >
            <label className="block space-y-1 text-sm">
              <span>What do you need?</span>
              <select name="operation" className="block rounded-md border bg-background px-3">
                {(proposed || scheduled) && (
                  <option value="reschedule">Request a different time</option>
                )}
                <option value="cancel">Cancel this visit</option>
              </select>
            </label>
            {(proposed || scheduled) && (
              <label className="block space-y-1 text-sm">
                <span>For a change, can you still attend at the original time?</span>
                <select name="original" className="block rounded-md border bg-background px-3">
                  <option value="yes">Yes, keep it for now</option>
                  <option value="no">No, release it</option>
                </select>
              </label>
            )}
            <label className="block space-y-1 text-sm">
              <span>Reason</span>
              <Textarea name="explanation" rows={2} minLength={5} maxLength={1000} required />
            </label>
            <Button variant="outline" disabled={busy}>
              Send request
            </Button>
          </form>
        </details>
      )}
    </div>
  );
}
