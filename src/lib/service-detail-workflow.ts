import { z } from "zod";
import { serviceProgress } from "@/lib/service-document";
import type { ServiceQuoteLine } from "@/lib/service-quotes";
export const cancellationSchema = z.object({
  applies: z.boolean(),
  review: z
    .object({
      state: z.enum(["pending", "approved", "declined"]),
      refund_due_paise: z.number().nullable(),
      refund: z.object({ id: z.string() }).nullable().optional(),
    })
    .nullable(),
});
export type CancellationState = z.infer<typeof cancellationSchema>;
export type LineAction =
  | "inspection"
  | "quote-edit"
  | "quote"
  | "payment"
  | "appointment"
  | "cancel"
  | "documents"
  | "confirmation";
type NextAction = { action: LineAction | "start"; label: string; hint: string };
export const groupLabel = {
  requested: "Requested",
  scheduled: "Scheduled",
  completed: "Completed",
  closed: "Cancelled / closed",
};
export const panelTitle: Record<LineAction, string> = {
  inspection: "Physical inspection",
  "quote-edit": "Prepare or revise quotation",
  quote: "Quotation and sharing",
  payment: "Advance payment",
  appointment: "Schedule and closeout",
  cancel: "Cancellation & refund",
  documents: "Documents and acceptance",
  confirmation: "Share service confirmation",
};
export function serviceGroup(line: ServiceQuoteLine): keyof typeof groupLabel {
  if (line.appointment_status === "completed") return "completed";
  if (["cancelled", "no_show"].includes(line.appointment_status ?? "")) return "closed";
  if (line.appointment_status === "scheduled") return "scheduled";
  return "requested";
}
export function displayServiceStatus(line: ServiceQuoteLine, cancellation?: CancellationState) {
  const review = cancellation?.review;
  if (review?.state === "pending") return "Cancellation under review";
  if (
    review?.state === "approved" &&
    !["cancelled", "completed", "no_show"].includes(line.appointment_status ?? "")
  )
    return "Cancellation approved";
  if (review?.state === "approved" && !review.refund && review.refund_due_paise)
    return "Refund due";
  if (review?.refund) return "Refund verified";
  if (
    serviceGroup(line) === "requested" &&
    line.quote?.status === "accepted" &&
    line.quote.amount > 0 &&
    line.quote.payment_state !== "verified"
  ) {
    return line.quote.payment_state === "pending"
      ? "Payment review pending"
      : line.quote.payment_state === "rejected"
        ? "Payment correction needed"
        : "Awaiting advance";
  }
  return serviceProgress(line);
}
export function serviceStatusTone(line: ServiceQuoteLine, cancellation?: CancellationState) {
  const label = displayServiceStatus(line, cancellation);
  if (["Completed", "Scheduled", "In progress", "Refund verified"].includes(label))
    return "border-emerald-200 bg-emerald-50 text-emerald-900";
  if (["Cancelled", "No show", "Declined"].includes(label))
    return "border-red-200 bg-red-50 text-red-900";
  if (label === "Requested") return "border-blue-200 bg-blue-50 text-blue-900";
  return "border-amber-200 bg-amber-50 text-amber-900";
}
export function nextServiceAction(
  line: ServiceQuoteLine,
  cancellation?: CancellationState,
  hasRecipient = true,
): NextAction {
  const review = cancellation?.review,
    payment = line.quote?.payment_state;
  const terminal = serviceGroup(line) === "closed" || serviceGroup(line) === "completed";
  if (review?.state === "pending" && payment === "pending")
    return {
      action: "payment",
      label: "Review payment",
      hint: "Check pending proof before deciding the refund.",
    };
  if (review?.state === "pending")
    return {
      action: "cancel",
      label: "Review cancellation",
      hint: "Record the cancellation decision and any refund due.",
    };
  if (review?.state === "approved" && !terminal)
    return {
      action: "appointment",
      label: "Close cancellation",
      hint: "Cancellation approved; close the appointment.",
    };
  if (review?.state === "approved" && !review.refund && Boolean(review.refund_due_paise))
    return {
      action: "cancel",
      label: "Record refund",
      hint: "Record only an actual verified refund transfer.",
    };
  if (terminal)
    return {
      action: "documents",
      label: "View receipts & documents",
      hint: serviceGroup(line) === "completed" ? "Service completed." : "Closed service history.",
    };
  if (
    ["required", "scheduled"].includes(line.inspection_state ?? "") &&
    !["offered", "accepted"].includes(line.quote?.status ?? "")
  )
    return {
      action: "inspection",
      label: line.inspection_state === "scheduled" ? "Manage inspection" : "Plan inspection",
      hint: "Complete the physical inspection before offering a quote.",
    };
  if (!line.quote)
    return {
      action: "quote-edit",
      label: "Prepare quote",
      hint: "Confirm scope and price, or require an inspection first.",
    };
  if (line.quote.status === "offered")
    return {
      action: "quote",
      label: hasRecipient ? "Share quote" : "View quotation",
      hint: "Awaiting customer acceptance. Share or resend the saved quotation.",
    };
  if (line.quote.status !== "accepted")
    return {
      action: "quote-edit",
      label: "Revise quote",
      hint:
        line.quote.status === "changes_requested"
          ? "Customer requested changes."
          : "Review the customer's response before issuing a new version.",
    };
  if (line.quote.amount > 0 && payment !== "verified" && serviceGroup(line) === "requested") {
    return {
      action: "payment",
      label:
        payment === "pending"
          ? "Verify advance"
          : payment === "disabled"
            ? "Payment details"
            : "Record advance",
      hint:
        payment === "pending"
          ? "Payment evidence received. Verify receipt before scheduling."
          : payment === "disabled"
            ? "Payment checkout unavailable; do not confirm scheduling."
            : "Advance payment must be verified before scheduling.",
    };
  }
  const status = serviceProgress(line);
  if (
    line.appointment_status === "scheduled" &&
    status !== "In progress" &&
    line.scheduled_at &&
    Date.parse(line.scheduled_at) <= Date.now()
  )
    return {
      action: "start",
      label: "Start service",
      hint: "Appointment time has begun. Record actual work start.",
    };
  if (status === "In progress")
    return {
      action: "appointment",
      label: "Complete service",
      hint: "Record actual completion or an updated outcome.",
    };
  if (line.appointment_status === "scheduled")
    return { action: "appointment", label: "Manage appointment", hint: "Confirmed date and time." };
  if (status === "Reschedule requested")
    return {
      action: "appointment",
      label: "Reschedule",
      hint: "Agree an updated appointment time.",
    };
  if (status === "Scheduling in progress")
    return {
      action: "appointment",
      label: "Manage scheduling",
      hint: "Appointment time not yet confirmed.",
    };
  return {
    action: "appointment",
    label: "Schedule service",
    hint:
      line.quote.amount === 0
        ? "Accepted. No advance payment required."
        : "Advance payment verified.",
  };
}
export function lineMenu(
  line: ServiceQuoteLine,
  verified: boolean,
): { action: LineAction; label: string }[] {
  const items: { action: LineAction; label: string }[] = [];
  const closed = serviceGroup(line) === "closed" || serviceGroup(line) === "completed";
  if (!closed && (!line.quote || !["accepted", "offered"].includes(line.quote.status)))
    items.push({ action: "inspection", label: "Physical inspection" });
  else if (line.inspection_state && line.inspection_state !== "not_required")
    items.push({ action: "inspection", label: "View inspection" });
  if (
    !closed &&
    line.quote?.status !== "accepted" &&
    !["required", "scheduled"].includes(line.inspection_state ?? "")
  )
    items.push({
      action: "quote-edit",
      label: line.quote ? "Revise quotation" : "Prepare quotation",
    });
  if (line.quote)
    items.push(
      { action: "quote", label: "View quotation" },
      { action: "documents", label: "Receipts, documents & acceptance" },
    );
  if (line.quote?.status === "accepted") {
    if (line.quote.amount > 0) items.push({ action: "payment", label: "Payment details" });
    items.push(
      { action: "appointment", label: "Appointment & closeout" },
      { action: "cancel", label: "Cancellation & refund" },
    );
    if (
      verified &&
      (line.appointment_status === "scheduled" || line.quote.payment_state === "verified")
    )
      items.push({ action: "confirmation", label: "Share confirmation" });
  }
  return items;
}
