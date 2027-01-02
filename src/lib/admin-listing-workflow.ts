import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";

const originSchema = z.enum(["owner_submitted", "admin_assisted", "application_origin_unverified"]);
export type ListingOrigin = z.infer<typeof originSchema>;
const workflowSchema = z.object({
  terms_ready: z.boolean(),
  review_unresolved: z.boolean(),
  has_review: z.boolean(),
  review_has_changes: z.boolean(),
  origin: originSchema,
});
export type ListingWorkflow = z.infer<typeof workflowSchema>;

// New Admin-only RPCs; narrow compatibility layer until generated database types are refreshed.
const rpc = supabase.rpc.bind(supabase) as unknown as (
  name: "admin_listing_application_origins" | "admin_listing_publication_workflow",
  args: { applications: string[] } | { property: string },
) => PromiseLike<{ data: unknown; error: unknown }>;

export async function listingApplicationOrigins(ids: string[]) {
  if (!ids.length) return {};
  try {
    const { data, error } = await rpc("admin_listing_application_origins", { applications: ids });
    const parsed = z.record(z.string(), originSchema).safeParse(data);
    return !error && parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}
export async function listingPublicationWorkflow(property: string) {
  try {
    const { data, error } = await rpc("admin_listing_publication_workflow", { property });
    const parsed = workflowSchema.safeParse(data);
    return !error && parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
export function listingOriginLabel(origin: ListingOrigin | undefined) {
  if (origin === "owner_submitted") return "Submitted by Owner";
  if (origin === "admin_assisted") return "Admin-assisted listing";
  return "Application origin not verified";
}
export function publicationBlocker(workflow: ListingWorkflow | null, price: number) {
  if (!workflow)
    return "Publication readiness is unavailable. Refresh publication status before proceeding.";
  if (price <= 0) return "Set an asking price before publishing.";
  if (workflow.review_unresolved)
    return "Review and resolve the Owner’s requested corrections before publishing.";
  if (!workflow.terms_ready)
    return "Record the Owner’s genuine terms consent or use the optional private review link.";
  return null;
}
