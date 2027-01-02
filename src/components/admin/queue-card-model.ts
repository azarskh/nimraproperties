import { requirementSummary, serviceQueueEntry } from "@/lib/concierge";
import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";
export type Requirement = z.infer<typeof requirementSummary>;
export type ServiceLine = {
  id: string;
  parent: z.infer<typeof serviceQueueEntry>;
  title: string;
  status: string;
  notes: string;
};
const serviceLineSchema = z.object({
  id: z.string(),
  concierge_request_id: z.string().nullable(),
  service_code: z.string(),
  status: z.string(),
  request_notes: z.string(),
});
export function flattenServiceLines(
  parents: z.infer<typeof serviceQueueEntry>[],
  lines: z.infer<typeof serviceLineSchema>[],
  titles: Record<string, string>,
): ServiceLine[] {
  const byId = new Map(parents.map((parent) => [parent.id, parent]));
  return lines.flatMap((line) => {
    const parent = byId.get(line.concierge_request_id ?? "");
    return parent
      ? [
          {
            id: line.id,
            parent,
            title: titles[line.service_code] ?? line.service_code.replaceAll("_", " "),
            status: line.status,
            notes: line.request_notes,
          },
        ]
      : [];
  });
}
export async function loadServiceLines() {
  const [queue, records, catalogue] = await Promise.all([
    supabase.rpc("admin_concierge_service_queue"),
    supabase.rpc("owner_service_records"),
    supabase.rpc("owner_service_catalogue"),
  ]);
  const parents = serviceQueueEntry.array().safeParse(queue.data);
  const lines = serviceLineSchema.array().safeParse(records.data);
  if (queue.error || records.error || catalogue.error || !parents.success || !lines.success)
    throw Error("Service requests could not load.");
  return flattenServiceLines(
    parents.data,
    lines.data,
    Object.fromEntries(
      z
        .array(z.object({ code: z.string(), title: z.string() }))
        .parse(catalogue.data)
        .map((item) => [item.code, item.title]),
    ),
  );
}
function values(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string").join(", ")
    : "";
}
function money(value: unknown) {
  return typeof value === "number"
    ? new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
      }).format(value)
    : "";
}
export function requirementCriteria(criteria: Record<string, unknown>) {
  const purpose =
    typeof criteria["purpose"] === "string"
      ? ({ sell: "Buy", buy: "Buy", rent: "Rent", lease: "Lease" }[criteria["purpose"]] ??
        criteria["purpose"])
      : "";
  return [
    purpose,
    values(criteria["types"]),
    values(criteria["bhk"]),
    values(criteria["localities"]),
    [money(criteria["min_price"]), money(criteria["max_price"])].filter(Boolean).join(" – "),
  ]
    .filter(Boolean)
    .join(" · ");
}
