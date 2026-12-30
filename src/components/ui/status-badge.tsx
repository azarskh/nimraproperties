import { cn } from "@/lib/utils";

const labels: Record<string, string> = {
  pending_review: "Awaiting review",
  awaiting_confirmation: "Awaiting confirmation",
  reschedule_requested: "Reschedule requested",
  changes_requested: "Changes requested",
  ready_to_publish: "Ready to publish",
  under_verification: "Being verified",
  no_show: "No-show",
  payment_hold: "Reserved for payment",
  pending_verification: "Awaiting verification",
  late_review: "Late payment under review",
  unknown: "Status unavailable",
};

const positive = new Set([
  "published",
  "approved",
  "confirmed",
  "scheduled",
  "completed",
  "paid",
  "verified",
]);
const informational = new Set(["new", "requested", "proposed"]);
const pending = new Set([
  "pending",
  "pending_review",
  "awaiting_confirmation",
  "awaiting_payment",
  "reschedule_requested",
  "changes_requested",
  "ready_to_publish",
  "under_verification",
  "unpaid",
  "payment_hold",
  "pending_verification",
  "late_review",
]);
const negative = new Set(["rejected", "cancelled", "no_show", "declined"]);

export function StatusBadge({
  status,
  className,
}: {
  status: string | null | undefined;
  className?: string;
}) {
  const key = status?.toLowerCase() ?? "unknown";
  const tone = positive.has(key)
    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
    : informational.has(key)
      ? "border-blue-200 bg-blue-50 text-blue-900"
      : pending.has(key)
        ? "border-amber-200 bg-amber-50 text-amber-900"
        : negative.has(key)
          ? "border-red-200 bg-red-50 text-red-900"
          : "border-slate-200 bg-slate-50 text-slate-700";
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        tone,
        className,
      )}
    >
      {labels[key] ?? key.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase())}
    </span>
  );
}
