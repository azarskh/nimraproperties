import type { z } from "zod";
import type { serviceRecord } from "@/lib/concierge";

export type ServiceQuoteRecord = z.infer<typeof serviceRecord>;
export type ServiceQuoteLine = ServiceQuoteRecord["lines"][number];
export type OfferedServiceQuote = ServiceQuoteLine & {
  quote: NonNullable<ServiceQuoteLine["quote"]>;
};
export const serviceQuoteCurrency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});

// Each submitted service request has a fixed set of distinct line IDs. Sort
// those immutable IDs (rather than service catalogue position or quote status)
// for a stable human-readable number on every screen and future quote version.
export function serviceQuoteReference(record: ServiceQuoteRecord, line: ServiceQuoteLine) {
  const order = record.lines.map((item) => item.id).sort();
  const ordinal = order.indexOf(line.id) + 1;
  return (
    record.reference + "-Q" + String(ordinal).padStart(2, "0") + "-V" + (line.quote?.version ?? 0)
  );
}
export function offeredServiceQuotes(record: ServiceQuoteRecord): OfferedServiceQuote[] {
  return record.lines.filter(
    (line): line is OfferedServiceQuote => line.quote?.status === "offered",
  );
}
export function serviceQuoteMessage({
  record,
  lines,
  customerName,
  privateLink,
  verified,
  message = "",
}: {
  record: ServiceQuoteRecord;
  lines: OfferedServiceQuote[];
  customerName: string;
  privateLink?: string;
  verified: boolean;
  message?: string;
}) {
  const prices = lines
    .map((line) =>
      [
        serviceQuoteReference(record, line) + " | " + line.title,
        "Scope: " + line.quote.scope,
        "Price: " + serviceQuoteCurrency.format(line.quote.amount / 100),
      ].join("\n"),
    )
    .join("\n\n");
  const total = serviceQuoteCurrency.format(
    lines.reduce((sum, line) => sum + line.quote.amount, 0) / 100,
  );
  return [
    "Hello " +
      customerName +
      ", Nimra Properties has prepared your quotation for request " +
      record.reference +
      ".",
    prices,
    "Total for these items: " + total,
    "Review our Terms & Conditions: https://nimraproperties.vercel.app/terms. After accepting the quoted scope and terms, the advance payment must be verified before your service date and time can be confirmed.",
    message.trim(),
    verified && privateLink
      ? "Review the quotation and confirm each item using your private tracking link: " +
        privateLink
      : "Please reply if you have any questions or would like to proceed. You can also review the quotation in your previously shared tracking link. If you need the link, reply here.",
    "Thank you, Nimra Properties",
  ]
    .filter(Boolean)
    .join("\n\n");
}
