import { CONTACT } from "@/lib/constants";
import {
  serviceQuoteCurrency,
  serviceQuoteReference,
  type ServiceQuoteLine,
  type ServiceQuoteRecord,
} from "@/lib/service-quotes";

type DocumentKind = "quotation" | "receipt" | "completion";
export function serviceDate(value?: string | null) {
  if (!value) return "Not recorded";
  return (
    new Date(value).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    }) + " IST"
  );
}
export function serviceProgress(line: ServiceQuoteLine) {
  if (line.appointment_status === "completed") return "Completed";
  if (line.appointment_status === "cancelled") return "Cancelled";
  if (line.appointment_status === "no_show") return "No show";
  if (line.appointment_status === "scheduled")
    return line.work_started_at &&
      (!line.scheduled_at || Date.parse(line.work_started_at) >= Date.parse(line.scheduled_at))
      ? "In progress"
      : "Scheduled";
  if (line.appointment_status === "reschedule_requested") return "Reschedule requested";
  if (line.appointment_status === "proposed" || line.appointment_status === "awaiting_confirmation")
    return "Scheduling in progress";
  if (line.quote?.status === "accepted") return "Accepted";
  if (line.quote?.status === "offered") return "Quoted";
  if (line.quote?.status === "changes_requested") return "Changes requested";
  if (line.quote?.status === "declined") return "Declined";
  if (line.inspection_state === "scheduled") return "Inspection scheduled";
  if (line.inspection_state === "required") return "Inspection required";
  if (line.inspection_state === "completed") return "Inspection completed";
  return "Requested";
}
const escape = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
export function serviceDocument(
  record: ServiceQuoteRecord,
  lines: ServiceQuoteLine[],
  kind: DocumentKind,
) {
  const selected = lines.filter(
    (line) =>
      line.quote &&
      (kind === "quotation" ||
        (kind === "receipt" && line.quote.receipt) ||
        (kind === "completion" && line.appointment_status === "completed")),
  );
  if (!selected.length) return null;
  const label =
    kind === "quotation"
      ? "Service quotation"
      : kind === "receipt"
        ? "Verified payment receipt"
        : "Service completion record";
  const ref =
    selected.length === 1 ? serviceQuoteReference(record, selected[0]!) : record.reference;
  const docId =
    kind === "receipt"
      ? "SR-" + selected.map((line) => line.quote!.receipt!.id).join("-")
      : kind === "completion"
        ? "SC-" + ref
        : ref;
  const total = selected.reduce(
    (sum, line) => sum + (kind === "receipt" ? line.quote!.receipt!.amount : line.quote!.amount),
    0,
  );
  const rows = selected
    .map((line) => {
      const q = line.quote!;
      const detail =
        kind === "receipt"
          ? "Verified " +
            serviceDate(q.receipt!.verified_at) +
            " / Transaction reference " +
            q.receipt!.reference
          : kind === "completion"
            ? "Scheduled " +
              serviceDate(line.scheduled_at) +
              " / " +
              (q.receipt ? "Payment verified" : "No verified payment receipt")
            : "Quote issued " + serviceDate(q.created_at) + " / " + q.status.replaceAll("_", " ");
      return (
        "<tr><td><strong>" +
        escape(line.title) +
        "</strong><small>" +
        escape(serviceQuoteReference(record, line)) +
        "</small><small>" +
        escape(detail) +
        "</small><p>" +
        escape(q.scope) +
        "</p></td><td class='amount'>" +
        escape(
          serviceQuoteCurrency.format((kind === "receipt" ? q.receipt!.amount : q.amount) / 100),
        ) +
        "</td></tr>"
      );
    })
    .join("");
  const caution =
    kind === "quotation"
      ? "This quotation sets out the proposed scope and price. It is not a tax invoice or proof of payment. Accept the scope and current Terms and Conditions before proceeding."
      : kind === "receipt"
        ? "This receipt records payment verified by Nimra Properties. It is not a GST tax invoice."
        : "This record confirms the recorded service completion. It does not prove payment; a separate verified payment receipt is required.";
  const html =
    "<!doctype html><html lang='en'><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>" +
    escape(label + " " + docId) +
    "</title><style>body{font:15px/1.55 Arial,sans-serif;color:#18372f;margin:32px;background:#f8f5ef}main{max-width:760px;margin:auto;padding:36px;background:#fff;border:1px solid #e3d8c4}header{border-bottom:3px solid #b6a071;padding-bottom:18px;display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap}h1,h2,p{margin:0 0 8px}h1{font-size:23px}h2{font-size:28px;margin-top:25px}small{display:block;color:#52635c;margin:4px 0}table{width:100%;border-collapse:collapse;margin-top:22px}th,td{border-bottom:1px solid #ddd;text-align:left;vertical-align:top;padding:12px 8px}th{background:#f0eee8}td p{white-space:pre-wrap;overflow-wrap:anywhere}.amount{text-align:right;white-space:nowrap}.total{text-align:right;font-weight:bold;padding:16px}.note{background:#f0eee8;padding:14px;margin-top:18px}.print{margin:0 auto 12px;display:block} @media print{body{margin:0;background:#fff}main{border:0;padding:10px;max-width:none}.print{display:none} tr{break-inside:avoid}} </style><button class='print' onclick='window.print()'>Print / Save as PDF</button><main><header><div><h1>Nimra Properties</h1><small>Your property. Our priority.</small></div><div><small>Call " +
    escape(CONTACT.callPhone) +
    "</small><small>WhatsApp " +
    escape(CONTACT.whatsappPhone) +
    "</small><small>" +
    escape(CONTACT.email) +
    "</small></div></header><h2>" +
    escape(label) +
    "</h2><p><strong>Document reference:</strong> " +
    escape(docId) +
    "</p><p><strong>Service request:</strong> " +
    escape(record.reference) +
    "</p><p><strong>Requester:</strong> " +
    escape(record.requester?.name ?? "Private contact pending verification") +
    " " +
    escape(record.requester?.phone ?? "") +
    "</p><p><strong>Property location:</strong> " +
    escape(record.location) +
    "</p><table><thead><tr><th>Item / scope</th><th class='amount'>" +
    (kind === "receipt" ? "Verified amount" : "Quoted amount") +
    "</th></tr></thead><tbody>" +
    rows +
    "</tbody></table><div class='total'>" +
    (kind === "receipt" ? "Total verified" : "Total quoted") +
    ": " +
    escape(serviceQuoteCurrency.format(total / 100)) +
    "</div><div class='note'>" +
    escape(caution) +
    "</div></main></html>";
  return { html, filename: docId.replace(/[^A-Za-z0-9-]/g, "_") + ".html" };
}
export function downloadServiceDocument(
  record: ServiceQuoteRecord,
  lines: ServiceQuoteLine[],
  kind: DocumentKind,
  print = false,
) {
  const documentData = serviceDocument(record, lines, kind);
  if (!documentData) return;
  const url = URL.createObjectURL(
    new Blob([documentData.html], { type: "text/html;charset=utf-8" }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  if (print) {
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
  } else anchor.download = documentData.filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}
