import { CONTACT } from "@/lib/constants";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { serviceDate, serviceProgress, downloadServiceDocument } from "@/lib/service-document";
import {
  serviceQuoteCurrency,
  serviceQuoteReference,
  type ServiceQuoteLine,
  type ServiceQuoteRecord,
} from "@/lib/service-quotes";
import { Download, Printer } from "lucide-react";

export function ServiceDocumentActions({
  record,
  lines,
  kind,
}: {
  record: ServiceQuoteRecord;
  lines: ServiceQuoteLine[];
  kind: "quotation" | "receipt" | "completion";
}) {
  const label =
    kind === "quotation"
      ? "quotation"
      : kind === "receipt"
        ? "payment receipt"
        : "completion record";
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => downloadServiceDocument(record, lines, kind)}
      >
        <Download className="size-4" /> Download {label}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => downloadServiceDocument(record, lines, kind, true)}
      >
        <Printer className="size-4" /> Print / PDF
      </Button>
    </div>
  );
}

export function ServiceQuotationDocument({ record }: { record: ServiceQuoteRecord }) {
  const lines = record.lines.filter(
    (line) => line.quote && ["offered", "accepted"].includes(line.quote.status),
  );
  if (!lines.length) return null;
  const total = lines.reduce((sum, line) => sum + line.quote!.amount, 0);
  return (
    <section
      aria-label="Service quotation"
      className="space-y-4 rounded-xl border bg-card p-4 sm:p-6"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-gold/40 pb-4">
        <Logo />
        <div className="text-xs text-muted-foreground">
          <p>Call: {CONTACT.callPhone}</p>
          <p>WhatsApp: {CONTACT.whatsappPhone}</p>
          <p>{CONTACT.email}</p>
        </div>
      </header>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Quotation / {record.reference}
        </p>
        <h2 className="mt-1 text-2xl font-semibold text-primary">
          Proposed service scope and price
        </h2>
        <p className="text-sm">
          Requester:{" "}
          {record.requester
            ? record.requester.name + " / " + record.requester.phone
            : "Contact pending verification"}
        </p>
        <p className="text-sm text-muted-foreground">{record.location}</p>
      </div>
      <div className="divide-y rounded-lg border">
        {lines.map((line) => (
          <article key={line.id} className="grid grid-cols-[1fr_auto] gap-2 p-3 text-sm">
            <div className="min-w-0">
              <h3 className="font-semibold">{line.title}</h3>
              <p className="break-words text-xs text-muted-foreground">
                {serviceQuoteReference(record, line)} / {serviceDate(line.quote!.created_at)}
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words">{line.quote!.scope}</p>
              <p className="mt-1 text-xs font-medium text-primary">{serviceProgress(line)}</p>
            </div>
            <p className="font-semibold">{serviceQuoteCurrency.format(line.quote!.amount / 100)}</p>
          </article>
        ))}
        <div className="flex justify-between gap-2 bg-secondary/40 p-3 font-semibold">
          <span>Total for quoted items</span>
          <span>{serviceQuoteCurrency.format(total / 100)}</span>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        This is a quotation, not a receipt or GST tax invoice. Review each service and accept the
        scope and price before proceeding. Items awaiting physical inspection are not included in
        the total.
      </p>
      <ServiceDocumentActions record={record} lines={lines} kind="quotation" />
    </section>
  );
}

export function ServiceOutcomeDocuments({
  record,
  line,
}: {
  record: ServiceQuoteRecord;
  line: ServiceQuoteLine;
}) {
  return (
    <div className="space-y-3">
      {line.quote?.receipt && (
        <section className="space-y-2 rounded-md border bg-secondary/30 p-3 text-sm">
          <h3 className="font-semibold text-primary">Verified payment receipt</h3>
          <p>
            {serviceQuoteCurrency.format(line.quote.receipt.amount / 100)} verified on{" "}
            {serviceDate(line.quote.receipt.verified_at)}
          </p>
          <ServiceDocumentActions record={record} lines={[line]} kind="receipt" />
        </section>
      )}
      {line.appointment_status === "completed" && (
        <section className="space-y-2 rounded-md border p-3 text-sm">
          <h3 className="font-semibold text-primary">Service completion record</h3>
          <p>
            {line.quote?.receipt
              ? "Completion recorded. Verified payment is shown separately."
              : "Completion recorded. No verified payment receipt exists; this is not proof of payment."}
          </p>
          <ServiceDocumentActions record={record} lines={[line]} kind="completion" />
        </section>
      )}
    </div>
  );
}
