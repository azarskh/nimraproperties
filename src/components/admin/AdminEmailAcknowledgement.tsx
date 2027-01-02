import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { z } from "zod";
import { MailCheck } from "lucide-react";

const replySchema = z.array(
  z.object({
    id: z.string(),
    acceptance_id: z.string(),
    received_at: z.string(),
    confirmation_subject: z.string(),
    evidence_reference: z.string(),
  }),
);
type Reply = z.infer<typeof replySchema>[number];

export function AdminEmailAcknowledgement({
  acceptanceId,
  disabled,
}: {
  acceptanceId: string;
  disabled?: boolean;
}) {
  const [replies, setReplies] = useState<Reply[]>();
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [subject, setSubject] = useState("");
  const [evidence, setEvidence] = useState("");
  const [date, setDate] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setReplies(undefined);
    void supabase
      .rpc("admin_nimra_email_acknowledgements", { acceptances: [acceptanceId] })
      .then(({ data, error }) => {
        if (!active) return;
        const parsed = replySchema.safeParse(data);
        if (error || !parsed.success) {
          setError("Could not load recorded email replies.");
          return;
        }
        setReplies(parsed.data);
      });
    return () => {
      active = false;
    };
  }, [acceptanceId, revision]);
  return (
    <div className="mt-3 space-y-2 border-t pt-3">
      <p className="text-xs font-medium text-primary">
        <MailCheck className="mr-1 inline size-4" aria-hidden="true" />
        Customer email acknowledgement
      </p>
      {replies?.length ? (
        <ul className="space-y-2">
          {replies.map((reply) => (
            <li className="text-xs" key={reply.id}>
              <strong>{reply.confirmation_subject}</strong>
              <br />
              Reply received{" "}
              {new Date(reply.received_at).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
              })}{" "}
              IST
              <br />
              <span className="break-all text-muted-foreground">
                Reference: {reply.evidence_reference}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">
          {replies ? "No email reply recorded." : "Checking recorded replies."}
        </p>
      )}
      {!disabled && (
        <Button size="sm" type="button" variant="outline" onClick={() => setOpen(!open)}>
          {open ? "Close" : "Record email reply"}
        </Button>
      )}
      {open && !disabled && (
        <div className="space-y-3 rounded-lg border bg-background p-3">
          <p className="text-xs text-muted-foreground">
            Only use this after the customer actually replies acknowledging the confirmation.
            Opening a Gmail draft or sending an email is not acceptance.
          </p>
          <label className="block text-xs font-medium">
            Confirmation subject
            <Input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={160}
              placeholder="e.g. Visit confirmed"
            />
          </label>
          <label className="block text-xs font-medium">
            Reply received (IST)
            <Input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="block text-xs font-medium">
            Email reference
            <Input
              value={evidence}
              onChange={(e) => setEvidence(e.target.value)}
              maxLength={300}
              placeholder="Gmail thread link or message ID"
            />
          </label>
          <label className="flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I received and checked the customer’s explicit acknowledgement of this confirmation.
          </label>
          <Button
            type="button"
            size="sm"
            disabled={!confirmed || !date || !subject.trim() || !evidence.trim() || busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              const received = new Date(date + ":00+05:30");
              if (!Number.isFinite(+received)) {
                setError("Enter the date and time of the received reply.");
                setBusy(false);
                return;
              }
              const result = await supabase.rpc("admin_record_nimra_email_acknowledgement", {
                acceptance: acceptanceId,
                received: received.toISOString(),
                subject: subject.trim(),
                evidence: evidence.trim(),
                explicit_reply: confirmed,
              });
              setBusy(false);
              if (result.error) {
                setError(result.error.message);
                return;
              }
              setOpen(false);
              setConfirmed(false);
              setSubject("");
              setEvidence("");
              setDate("");
              setRevision((i) => i + 1);
            }}
          >
            Save received acknowledgement
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
