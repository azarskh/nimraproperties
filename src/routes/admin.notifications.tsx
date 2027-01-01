import { useRecordPreference } from "@/lib/admin-record-filters";
import { AdminRecordFilters } from "@/components/admin/RecordFilters";
import { appointmentDayAfter } from "@/lib/appointment-dates";
import { RecordPagination } from "@/components/admin/RecordPagination";
import { useAdminRecordFilters } from "@/lib/admin-record-filters";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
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
  const dates = useAdminRecordFilters("notifications");
  const [items, setItems] = useState<Notification[]>([]);
  const [filter, setFilter] = useRecordPreference("notifications:filter", "all");
  const [read, setRead] = useRecordPreference("notifications:read", "");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const { from, to, oldest } = dates.value;
  const [selection, setSelection] = useState({ filters: "", page: 1 });
  const [count, setCount] = useState(0);
  const [revision, refresh] = useState(0);
  const key = JSON.stringify([from, to, oldest, filter, read]);
  const page = selection.filters === key ? selection.page : 1;
  const size = 30;
  const pages = Math.max(1, Math.ceil(count / size));
  useEffect(() => {
    let current = true;
    setLoading(true);
    let query = supabase.from("admin_notifications").select("*", { count: "exact" });
    if (from) query = query.gte("created_at", from + "T00:00:00+05:30");
    if (to) query = query.lt("created_at", appointmentDayAfter(to, 1) + "T00:00:00+05:30");
    if (filter === "unread" || read === "unread") query = query.is("read_at", null);
    if (read === "read") query = query.not("read_at", "is", null);
    if (filter === "properties") query = query.in("entity_type", ["application", "property"]);
    if (filter === "appointments")
      query = query.in("entity_type", ["visit", "shoot", "service_appointment"]);
    if (filter === "leads") query = query.in("entity_type", ["enquiry", "concierge_requirement"]);
    if (filter === "services")
      query = query.in("entity_type", ["concierge_service", "service_appointment"]);
    void query
      .order("created_at", { ascending: oldest })
      .order("id", { ascending: oldest })
      .range((page - 1) * size, page * size - 1)
      .then(({ data, error, count }) => {
        if (!current) return;
        const last = Math.max(1, Math.ceil((count ?? 0) / size));
        if (!error && page > last) {
          setSelection({ filters: key, page: last });
          return;
        }
        setLoading(false);
        setFailed(!!error);
        setCount(count ?? 0);
        setItems(data ?? []);
      });
    return () => {
      current = false;
    };
  }, [filter, from, key, oldest, page, read, revision, to]);
  async function markAll() {
    const { error } = await supabase
      .from("admin_notifications")
      .update({ read_at: new Date().toISOString() })
      .is("read_at", null);
    if (error) setFailed(true);
    else refresh((value) => value + 1);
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
        {["all", "unread", "properties", "appointments", "leads", "services"].map((value) => (
          <Button
            key={value}
            size="sm"
            variant={filter === value ? "default" : "outline"}
            aria-pressed={filter === value}
            className="capitalize"
            onClick={() => {
              setFilter(value);
              if (value === "unread") setRead("");
            }}
          >
            {value}
          </Button>
        ))}
      </div>
      <div className="my-3">
        <AdminRecordFilters
          fields={
            <>
              <label className="grid gap-1 text-sm">
                Read state
                <select
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                  defaultValue={read}
                  name="read"
                >
                  <option value="">All</option>
                  <option value="unread">Unread</option>
                  <option value="read">Read</option>
                </select>
              </label>
            </>
          }
          onApply={(form) => {
            setRead(String(form.get("read") ?? ""));
            if (filter === "unread") setFilter("all");
          }}
          active={[
            read !== "" ? { label: "read · " + read, clear: () => setRead("") } : null,
          ].filter((item) => item !== null)}

          filters={dates}
          label="Received"
          onReset={() => {
            setFilter("all");
            setRead("");
          }}
        />
      </div>
      {failed && (
        <p role="alert" className="mt-5 text-destructive">
          Notifications could not be loaded or updated.
        </p>
      )}
      {loading ? (
        <p className="mt-6">Loading notifications…</p>
      ) : !items.length ? (
        <p className="mt-6 rounded-xl border bg-card p-8 text-muted-foreground">
          No notifications match this filter.
        </p>
      ) : (
        <ul className="mt-6 overflow-hidden rounded-xl border bg-card">
          {items.map((item) => (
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
                  {new Date(item.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}{" "}
                  IST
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
                  if (!error) refresh((value) => value + 1);
                  else setFailed(true);
                }}
              >
                Mark as {item.read_at ? "unread" : "read"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!loading && !failed && (
        <>
          <p className="my-2 text-sm">{count} matching notifications</p>
          <RecordPagination
            page={page}
            pages={pages}
            select={(next) => setSelection({ filters: key, page: next })}
          />
        </>
      )}
    </AdminShell>
  );
}
