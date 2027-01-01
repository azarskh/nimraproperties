import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type Notification = Tables<"admin_notifications">;

export function notificationPath(item: Notification) {
  if (item.entity_type === "concierge_requirement") return `/admin/requirements/${item.entity_id}`;
  if (item.entity_type === "concierge_service") return `/admin/service-requests/${item.entity_id}`;
  if (item.entity_type === "application") return `/admin/applications/${item.entity_id}`;
  if (item.entity_type === "property") return `/admin/properties/${item.entity_id}`;
  if (item.entity_type === "enquiry") return `/admin/enquiries/${item.entity_id}`;
  if (item.entity_type === "visit") return `/admin/visits/${item.entity_id}`;
  if (
    item.entity_type === "service_appointment" ||
    (item.entity_type === "shoot" && /listing assistance/i.test(item.title))
  )
    return `/admin/service-appointments/${item.entity_id}`;
  if (item.entity_type === "shoot") return `/admin/photoshoots/${item.entity_id}`;
  return "/admin/dashboard";
}

export async function markNotificationRead(item: Notification) {
  return supabase
    .from("admin_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", item.id)
    .is("read_at", null);
}
