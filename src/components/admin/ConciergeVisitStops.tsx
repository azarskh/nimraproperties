import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { productionOrigin } from "@/lib/production-url";
import { normalizeWhatsAppRecipient, whatsappDraft } from "@/lib/concierge";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";

const recordSchema = z.object({
  requirement_id: z.string(),
  reference: z.string(),
  version: z.string(),
  appointment_status: z.string(),
  start: z.string().nullable(),
  finish: z.string().nullable(),
  stops: z.array(
    z.object({
      property_id: z.string(),
      title: z.string(),
      starts_at: z.string().nullable(),
      outcome: z.string().nullable(),
      recorded_at: z.string().nullable(),
      feedback: z.string().nullable(),
      comment: z.string().nullable(),
      notes: z.string().nullable(),
    }),
  ),
});
const outcomes: Record<string, string> = {
  visited: "Visited",
  owner_unavailable: "Owner unavailable",
  skipped: "Skipped",
  no_show: "No show",
  reschedule: "Needs another visit",
};
const responses: Record<string, string> = {
  interested: "Interested, ready to proceed",
  need_details: "Needs more details",
  need_time: "Needs time",
  not_interested: "Not interested",
};

const contactSchema = z.object({
  full_name: z.string(),
  phone: z.string(),
  verified_at: z.string().nullable(),
  contact_via: z.string(),
});

export function ConciergeVisitStops({ appointment }: { appointment: string }) {
  return <StopsWorkspace key={appointment} appointment={appointment} />;
}

function StopsWorkspace({ appointment }: { appointment: string }) {
  const [record, setRecord] = useState<z.infer<typeof recordSchema>>();
  const [issue, setIssue] = useState("");
  const [revision, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [feedbackLink, setFeedbackLink] = useState("");
  const [contact, setContact] = useState<z.infer<typeof contactSchema> | null>();
  const [copyStatus, setCopyStatus] = useState("");
  useEffect(() => {
    let alive = true;
    void supabase.rpc("admin_concierge_visit", { appointment }).then(({ data, error }) => {
      if (!alive) return;
      const parsed = recordSchema.safeParse(data);
      setRecord(parsed.success ? parsed.data : undefined);
      if (error) setIssue("Could not check concierge visit details.");
      if (parsed.success && parsed.data.appointment_status === "completed") {
        void supabase
          .rpc("admin_concierge_detail", { requirement: parsed.data.requirement_id })
          .then(
            ({ data, error }) => {
              if (!alive) return;
              const person = contactSchema.safeParse(data);
              setContact(!error && person.success ? person.data : null);
            },
            () => {
              if (alive) setContact(null);
            },
          );
      }
    });
    return () => {
      alive = false;
    };
  }, [appointment, revision]);

  if (!record) return issue ? <p role="alert">{issue}</p> : null;
  const recipient =
    contact?.verified_at && contact.contact_via === "whatsapp"
      ? normalizeWhatsAppRecipient(contact.phone)
      : null;
  const visited = record.stops.filter((stop) => stop.outcome === "visited");
  const feedbackDraft =
    feedbackLink && recipient
      ? whatsappDraft(
          recipient,
          "Hello " +
            contact?.full_name +
            ", thank you for joining the Nimra Properties guided visit. Please share your feedback for the properties you visited: " +
            visited.map((stop) => stop.title).join(", ") +
            ". Tell us if you would like to proceed, need more details, need time, or are not interested. Your private feedback form: " +
            feedbackLink,
        )
      : null;
  return (
    <section className="mt-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-primary">On-site itinerary</h2>
        <Link
          to="/admin/requirements/$requirementId"
          params={{ requirementId: record.requirement_id }}
          className="text-sm text-primary underline"
        >
          {record.reference}
        </Link>
      </div>
      <p className="text-sm text-muted-foreground">
        Record each outcome before completing the visit.
      </p>
      {issue && (
        <p role="alert" className="text-sm text-destructive">
          {issue}
        </p>
      )}
      {record.appointment_status === "completed" &&
        record.stops.some((stop) => stop.outcome === "visited") && (
          <div className="space-y-2 rounded-lg border bg-card p-4">
            <h3 className="font-semibold text-primary">Share visit feedback</h3>
            <p className="text-sm text-muted-foreground">
              The private form lists only visited properties. The Seeker can record their decision
              for each property.
            </p>
            {contact === undefined ? (
              <p role="status" className="text-sm">
                Checking the Seeker contact.
              </p>
            ) : !contact?.verified_at ? (
              <p className="text-sm">
                Confirm the Seeker contact on the linked requirement before sharing their private
                feedback form.
              </p>
            ) : (
              <p className="text-sm">
                Verified Seeker: {contact.full_name}.{" "}
                {contact.contact_via === "whatsapp"
                  ? "WhatsApp preferred."
                  : "Use their preferred contact channel."}
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Generating a new private link replaces any previous feedback link.
            </p>
            <Button
              variant="outline"
              disabled={busy || !contact?.verified_at}
              onClick={async () => {
                setBusy(true);
                setIssue("");
                setCopyStatus("");
                try {
                  const { data, error } = await supabase.rpc("issue_concierge_feedback_link", {
                    appointment,
                  });
                  if (error || !data) setIssue("Could not prepare the feedback link.");
                  else setFeedbackLink(`${productionOrigin}/visit-feedback/${appointment}#${data}`);
                } catch {
                  setIssue("Could not prepare the feedback link. Try again.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {feedbackLink
                ? "Replace private feedback link"
                : "Prepare or replace private feedback link"}
            </Button>
            {feedbackLink && (
              <>
                <p className="break-all select-all text-xs">{feedbackLink}</p>
                <p className="text-xs text-muted-foreground">
                  Replacing this link invalidates the previous feedback link.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    type="button"
                    onClick={() =>
                      void navigator.clipboard.writeText(feedbackLink).then(
                        () => setCopyStatus("Feedback link copied."),
                        () => setCopyStatus("Select and copy the link above."),
                      )
                    }
                  >
                    Copy feedback link
                  </Button>
                  {feedbackDraft && (
                    <Button asChild>
                      <a href={feedbackDraft} target="_blank" rel="noreferrer">
                        Share feedback on WhatsApp
                      </a>
                    </Button>
                  )}
                </div>
                {copyStatus && (
                  <p role="status" className="text-sm">
                    {copyStatus}
                  </p>
                )}
                {feedbackDraft && (
                  <p className="text-xs text-muted-foreground">
                    WhatsApp opens the message to the verified Seeker. Review and send it manually.
                  </p>
                )}
              </>
            )}
          </div>
        )}
      {record.appointment_status === "scheduled" &&
        record.start &&
        record.finish &&
        Date.parse(record.start) <= Date.now() &&
        Date.parse(record.finish) > Date.now() && (
          <details className="rounded-lg border p-4">
            <summary className="cursor-pointer font-medium text-primary">
              Add an agreed stop
            </summary>
            <form
              className="mt-2 space-y-2"
              onSubmit={async (event) => {
                event.preventDefault();
                if (busy) return;
                const form = new FormData(event.currentTarget);
                setBusy(true);
                setIssue("");
                try {
                  const { error } = await supabase.rpc("add_concierge_stop", {
                    appointment,
                    version: record.version,
                    property: String(form.get("property")),
                    starts_at: String(form.get("time")),
                    reason: String(form.get("reason")),
                    seeker_consent: String(form.get("seeker")),
                    owner_confirmation: String(form.get("owner")),
                  });
                  if (error)
                    setIssue(
                      "Could not add the stop. Check that the property is available and the extra time does not conflict.",
                    );
                  else refresh((current) => current + 1);
                } catch {
                  setIssue("The connection was interrupted. Refresh to see the current itinerary.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label className="block space-y-1 text-sm">
                <span>Property record ID</span>
                <Input name="property" required pattern="[0-9a-fA-F-]{36}" />
              </label>
              <label className="block space-y-1 text-sm">
                <span>Proposed start (IST)</span>
                <Input name="time" type="datetime-local" required />
              </label>
              <label className="block space-y-1 text-sm">
                <span>Reason for adding this property</span>
                <Input name="reason" minLength={5} maxLength={500} required />
              </label>
              <label className="block space-y-1 text-sm">
                <span>How the Seeker consented</span>
                <Input name="seeker" minLength={8} maxLength={500} required />
              </label>
              <label className="block space-y-1 text-sm">
                <span>How the Owner confirmed access</span>
                <Input name="owner" minLength={8} maxLength={500} required />
              </label>
              <Button disabled={busy}>Add stop and update reservation</Button>
            </form>
          </details>
        )}
      {record.stops.map((stop, index) => (
        <article key={stop.property_id} className="space-y-2 rounded-lg border bg-card p-4">
          <h3 className="font-medium">
            {index + 1}. {stop.title}
          </h3>
          {stop.starts_at && (
            <p className="text-sm">
              {new Date(stop.starts_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
            </p>
          )}
          {stop.outcome ? (
            <>
              <p className="text-sm">
                <strong>{outcomes[stop.outcome]}</strong>
                {stop.recorded_at
                  ? " · " +
                    new Date(stop.recorded_at).toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    }) +
                    " IST"
                  : null}
              </p>
              {stop.notes && (
                <details>
                  <summary className="cursor-pointer text-sm">Private staff note</summary>
                  <p className="text-sm">{stop.notes}</p>
                </details>
              )}
              {stop.feedback && (
                <div className="text-sm">
                  <strong>Seeker feedback</strong>
                  <p>{responses[stop.feedback]}</p>
                  {stop.comment && <p>{stop.comment}</p>}
                </div>
              )}
            </>
          ) : stop.starts_at && Date.parse(stop.starts_at) <= Date.now() ? (
            <form
              className="space-y-2"
              onSubmit={async (event) => {
                event.preventDefault();
                if (busy) return;
                const form = new FormData(event.currentTarget);
                const submitted = event.nativeEvent as SubmitEvent;
                const outcome =
                  submitted.submitter?.getAttribute("value") ?? String(form.get("outcome") ?? "");
                setBusy(true);
                setIssue("");
                try {
                  const { error } = await supabase.rpc("admin_record_concierge_stop", {
                    appointment,
                    property: stop.property_id,
                    outcome,
                    notes: String(form.get("notes") ?? ""),
                  });
                  if (error)
                    setIssue(
                      "Could not save the outcome. Check that the visit is active and the stop has begun.",
                    );
                  else refresh((value) => value + 1);
                } catch {
                  setIssue(
                    "The connection was interrupted. Refresh and check the stop before retrying.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Button disabled={busy} name="action" value="visited">
                Mark visited
              </Button>
              <details>
                <summary className="cursor-pointer text-sm text-primary">
                  Other outcomes or private note
                </summary>
                <div className="mt-2 space-y-2">
                  <label className="block space-y-1 text-sm">
                    <span>Outcome</span>
                    <select name="outcome" className="w-full rounded-md border bg-background px-3">
                      {Object.entries(outcomes).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span>Private staff note (optional)</span>
                    <Textarea name="notes" rows={2} maxLength={1000} />
                  </label>
                  <Button variant="outline" disabled={busy}>
                    Save outcome
                  </Button>
                </div>
              </details>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">
              Outcomes are available once this stop begins.
            </p>
          )}
        </article>
      ))}
    </section>
  );
}
