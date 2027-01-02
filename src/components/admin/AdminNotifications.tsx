import { useCallback, useEffect, useState } from "react";
import { useAdminRefreshTick } from "@/lib/use-admin-refresh";
import { Bell } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  markNotificationRead,
  notificationPath,
  type Notification,
} from "@/lib/admin-notifications";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function AdminNotifications() {
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const [recent, count] = await Promise.all([
      supabase
        .from("admin_notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("admin_notifications")
        .select("id", { count: "exact", head: true })
        .is("read_at", null),
    ]);
    setFailed(!!recent.error || !!count.error);
    if (!recent.error) setItems(recent.data ?? []);
    if (!count.error) setUnread(count.count ?? 0);
  }, []);
  const refreshTick = useAdminRefreshTick();
  useEffect(() => {
    void load();
  }, [load, refreshTick]);
  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) void load();
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="relative gap-2"
          aria-label={`Notifications, ${unread} unread`}
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Notifications</span>
          {unread > 0 && (
            <span className="rounded-full bg-amber-100 px-1.5 text-xs font-semibold text-amber-900">
              {unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(90vw,24rem)] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <strong>Notifications</strong>
          <a href="/admin/notifications" className="text-sm text-primary underline">
            View all
          </a>
        </div>
        {failed ? (
          <p role="alert" className="p-4 text-sm">
            Notifications could not be loaded.
          </p>
        ) : items.length ? (
          <div className="max-h-96 overflow-y-auto">
            {items.map((item) => (
              <a
                key={item.id}
                href={notificationPath(item)}
                onClick={async (event) => {
                  event.preventDefault();
                  if (!item.read_at) await markNotificationRead(item);
                  window.location.assign(notificationPath(item));
                }}
                className={`block border-b p-4 text-sm hover:bg-secondary ${!item.read_at ? "bg-amber-50/60" : ""}`}
              >
                <strong>{item.title}</strong>
                <span className="ml-2 text-xs text-muted-foreground">
                  {new Date(item.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}{" "}
                  IST
                </span>
                <p className="mt-1 text-muted-foreground">{item.description}</p>
              </a>
            ))}
          </div>
        ) : (
          <p className="p-4 text-sm text-muted-foreground">No notifications yet.</p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
