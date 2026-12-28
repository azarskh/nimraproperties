import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import {
  markNotificationRead,
  notificationPath,
  type Notification,
} from "@/lib/admin-notifications";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/admin/notifications")({ component: Notifications });

function Notifications() {
  const [items, setItems] = useState<Notification[]>([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("admin_notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    setLoading(false);
    setFailed(!!error);
    if (!error) setItems(data ?? []);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const visible = items.filter(
    (item) =>
      filter === "all" ||
      (filter === "unread" && !item.read_at) ||
      (filter === "properties" && ["application", "property"].includes(item.entity_type)) ||
      (filter === "appointments" && ["visit", "shoot"].includes(item.entity_type)) ||
      (filter === "leads" && item.entity_type === "enquiry"),
  );
  async function markAll() {
    const { error } = await supabase
      .from("admin_notifications")
      .update({ read_at: new Date().toISOString() })
      .is("read_at", null);
    if (error) setFailed(true);
    else void load();
  }
  return (
    <AdminShell>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold text-primary">Notifications</h1>
          <p className="mt-2 text-muted-foreground">
            Business activity requiring attention and recent updates.
          </p>
        </div>
        <Button variant="outline" onClick={() => void markAll()}>
          Mark all as read
        </Button>
      </div>
      <div className="mt-5 flex flex-wrap gap-2" aria-label="Notification filters">
        {["all", "unread", "properties", "appointments", "leads"].map((value) => (
          <Button
            key={value}
            size="sm"
            variant={filter === value ? "default" : "outline"}
            aria-pressed={filter === value}
            className="capitalize"
            onClick={() => setFilter(value)}
          >
            {value}
          </Button>
        ))}
      </div>
      {failed && (
        <p role="alert" className="mt-5 text-destructive">
          Notifications could not be loaded or updated.
        </p>
      )}
      {loading ? (
        <p className="mt-6">Loading notifications…</p>
      ) : !visible.length ? (
        <p className="mt-6 rounded-xl border bg-card p-8 text-muted-foreground">
          No notifications match this filter.
        </p>
      ) : (
        <ul className="mt-6 overflow-hidden rounded-xl border bg-card">
          {visible.map((item) => (
            <li key={item.id} className={`border-b p-4 ${item.read_at ? "" : "bg-amber-50/60"}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <a
                  href={notificationPath(item)}
                  className="font-semibold text-primary hover:underline"
                  onClick={async (event) => {
                    event.preventDefault();
                    if (!item.read_at) await markNotificationRead(item);
                    window.location.assign(notificationPath(item));
                  }}
                >
                  {item.title}
                </a>
                <time className="text-xs text-muted-foreground" dateTime={item.created_at}>
                  {new Date(item.created_at).toLocaleString("en-IN")}
                </time>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{item.description}</p>
              <button
                className="mt-2 text-sm text-primary underline"
                onClick={async () => {
                  const { error } = await supabase
                    .from("admin_notifications")
                    .update({ read_at: item.read_at ? null : new Date().toISOString() })
                    .eq("id", item.id);
                  if (!error) void load();
                  else setFailed(true);
                }}
              >
                Mark as {item.read_at ? "unread" : "read"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </AdminShell>
  );
}
