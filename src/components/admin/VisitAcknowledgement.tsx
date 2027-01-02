import { AcknowledgementQuickActions } from "./AcknowledgementQuickActions";
import { NIMRA_TERMS_VERSION } from "@/lib/nimra-terms";
import { useEffect, useState } from "react";
import { Mail, MessageSquare, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { CONTACT } from "@/lib/constants";
import { acknowledgementLedgerSchema } from "./owner-acknowledgement";
import {
  visitAcceptance,
  visitAcknowledgementDraft,
  visitAcknowledgementLinks,
  type VisitAcknowledgementContext,
} from "./visit-acknowledgement";
export function VisitAcknowledgement({
  row,
  compact = false,
}: {
  row: VisitAcknowledgementContext;
  compact?: boolean;
}) {
  const [ledger, setLedger] = useState<ReturnType<typeof acknowledgementLedgerSchema.parse>>();
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const eligible = ["requested", "scheduled", "completed"].includes(row.status);
  useEffect(() => {
    if (!eligible) return;
    let active = true;
    setLedger(undefined);
    setFailed(false);
    setCopied(false);
    void supabase.rpc("admin_nimra_terms", { record_kind: "visit", record_id: row.id }).then(
      ({ data, error }) => {
        if (!active) return;
        const parsed = acknowledgementLedgerSchema.safeParse(data);
        setFailed(!!error || !parsed.success);
        setLedger(!error && parsed.success ? parsed.data : []);
      },
      () => {
        if (active) {
          setFailed(true);
          setLedger([]);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [row.id, row.status, eligible]);
  if (!eligible) return null;
  const draft = ledger ? visitAcknowledgementDraft(row, ledger, compact) : null;
  const links = ledger ? visitAcknowledgementLinks(row, ledger, compact) : null;
  const title =
    row.status === "requested"
      ? "Request received"
      : row.status === "scheduled"
        ? "Visit confirmation"
        : "Visit completion";
  if (compact) {
    const consent = ledger ? visitAcceptance(row, ledger) : undefined;
    const status =
      ledger === undefined
        ? "Checking recorded consent"
        : failed
          ? "Consent history unavailable"
          : consent?.version === NIMRA_TERMS_VERSION
            ? (consent.assisted
                ? "Current Terms agreement recorded by staff · "
                : "Current Terms accepted · ") + consent.version
            : consent
              ? (consent.assisted
                  ? "Earlier agreement recorded by staff · "
                  : "Earlier consent recorded · ") + consent.version
              : "Consent not recorded";
    return <AcknowledgementQuickActions links={links} consentStatus={status} />;
  }
  return (
    <section className="mt-4 space-y-3 rounded-xl border bg-card p-4">
      <div>
        <h2 className="font-semibold text-primary">Seeker acknowledgement · {title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Prepare a message for the Seeker on this visit. Review the draft and send it manually; no
          message is sent automatically.
        </p>
      </div>
      <p className="text-sm">
        <span className="text-muted-foreground">Recipient: </span>
        {row.seeker_name || "Seeker on this visit"}
      </p>
      {ledger === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          Checking recorded consent.
        </p>
      ) : (
        <>
          {failed && (
            <p role="status" className="text-xs text-muted-foreground">
              Acceptance history unavailable. This draft makes no claim about consent.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {links?.gmail ? (
              <Button asChild>
                <a href={links.gmail} target="_blank" rel="noreferrer">
                  <Mail className="size-4" aria-hidden="true" /> Email acknowledgement
                </a>
              </Button>
            ) : (
              <Button disabled>
                <Mail className="size-4" aria-hidden="true" /> Email acknowledgement
              </Button>
            )}
            {links?.whatsapp ? (
              <Button asChild variant="outline">
                <a href={links.whatsapp} target="_blank" rel="noreferrer">
                  <MessageSquare className="size-4" aria-hidden="true" /> WhatsApp acknowledgement
                </a>
              </Button>
            ) : (
              <Button variant="outline" disabled>
                <MessageSquare className="size-4" aria-hidden="true" /> WhatsApp acknowledgement
              </Button>
            )}
            {links?.mailto && (
              <Button asChild size="sm" variant="ghost">
                <a href={links.mailto}>Use email app instead</a>
              </Button>
            )}
          </div>
          {!links?.gmail && !links?.whatsapp && (
            <p className="text-sm text-muted-foreground">
              No valid email or mobile is available for this Seeker.
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Gmail uses {CONTACT.email} as the account hint if signed in. Check the recipient and
            sending account before pressing Send.
          </p>
          <details className="rounded-lg border p-3">
            <summary className="cursor-pointer text-sm font-medium text-primary">
              Review or copy message
            </summary>
            <p className="mt-3 text-sm font-semibold">{draft?.subject}</p>
            <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-sm">
              {draft?.body}
            </pre>
            <Button
              size="sm"
              variant="outline"
              className="mt-3"
              disabled={!links?.gmail && !links?.whatsapp}
              onClick={() => {
                if (draft)
                  void navigator.clipboard.writeText(draft.subject + "\n\n" + draft.body).then(
                    () => setCopied(true),
                    () => setCopied(false),
                  );
              }}
            >
              <Copy className="size-4" aria-hidden="true" />
              {copied ? "Copied" : "Copy draft"}
            </Button>
          </details>
        </>
      )}
    </section>
  );
}
